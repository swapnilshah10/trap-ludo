//! Routes under /api. Contract: web/src/account/api-types.ts.

use std::{
    sync::Arc,
    time::{Duration, SystemTime},
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{
        DefaultBodyLimit, Query, Request, State,
        rejection::{BytesRejection, QueryRejection},
    },
    http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, header},
    middleware::{Next, from_fn_with_state},
    response::{AppendHeaders, IntoResponse, Response},
    routing::{any, get, post},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sqlx::{Postgres, pool::PoolConnection};

use crate::{
    Inner,
    cookies::{Hash, Token},
    daily::{self, Daily},
    db,
    google::{Reject, clean_picture},
    limit::Cost,
    people::{self, NewSignIn, Person, User},
    rivals::{self, Rival},
    save::{Track, today},
    stats::{self, HistoryPage, Stats, iso},
    text::clean_name,
    writer::{MANY_TRACKS, MAX_TRACKS},
};

const APP_HEADER: &str = "x-trap-ludo";
const MAX_BODY: usize = 8 * 1024;
/// How long a user waits for a sleeping database.
const DB_WAIT: Duration = Duration::from_secs(6);
/// Loading Google's keys, waiting for the database, and the queries.
const REQUEST_TIME: Duration = Duration::from_secs(20);
const MAX_PAGE: usize = 50;
const MAX_TRACK_EVENTS: usize = 20;
const MAX_TRACK_VALUE: usize = 24;

type App = State<Arc<Inner>>;
type Body = Result<Bytes, BytesRejection>;

#[derive(Clone, Copy, Debug)]
pub enum ApiError {
    BadRequest,
    Forbidden,
    NotFound,
    NotSignedIn,
    BadToken,
    RateLimited,
    Unavailable,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, error) = match self {
            Self::BadRequest => (StatusCode::BAD_REQUEST, "bad_request"),
            Self::Forbidden => (StatusCode::FORBIDDEN, "bad_request"),
            Self::NotFound => (StatusCode::NOT_FOUND, "bad_request"),
            Self::NotSignedIn => (StatusCode::UNAUTHORIZED, "not_signed_in"),
            Self::BadToken => (StatusCode::UNAUTHORIZED, "bad_token"),
            Self::RateLimited => (StatusCode::TOO_MANY_REQUESTS, "rate_limited"),
            Self::Unavailable => (StatusCode::SERVICE_UNAVAILABLE, "unavailable"),
        };
        (status, Json(serde_json::json!({ "error": error }))).into_response()
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        tracing::warn!(reason = db::reason(&e), "database request failed");
        Self::Unavailable
    }
}

#[derive(Serialize)]
struct Me {
    user: Option<PublicUser>,
    google_client_id: Option<String>,
    saving: bool,
}

/// Never holds the email address.
#[derive(Serialize)]
struct PublicUser {
    name: String,
    picture: Option<String>,
    since: String,
}

pub fn router(inner: Arc<Inner>) -> Router {
    Router::new()
        .route("/api/me", get(me).patch(rename).delete(delete_me))
        .route("/api/me/stats", get(my_stats))
        .route("/api/me/games", get(my_games))
        .route("/api/me/rivals", get(my_rivals))
        .route("/api/daily", get(daily_board))
        .route("/api/auth/google", post(sign_in))
        .route("/api/auth/logout", post(log_out))
        .route("/api/track", post(track))
        // Otherwise an unknown path would get the web app's page.
        .route("/api/{*path}", any(async || ApiError::NotFound))
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .layer(from_fn_with_state(inner.clone(), guard))
        .with_state(inner)
}

async fn guard(State(inner): App, req: Request, next: Next) -> Response {
    let mut res = match check(&inner, &req) {
        Err(e) => e.into_response(),
        Ok(()) => tokio::time::timeout(REQUEST_TIME, next.run(req))
            .await
            .unwrap_or_else(|_| ApiError::Unavailable.into_response()),
    };
    let headers = res.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    res
}

fn check(inner: &Inner, req: &Request) -> Result<(), ApiError> {
    let headers = req.headers();
    if let Some(origin) = headers.get(header::ORIGIN)
        && !origin.to_str().is_ok_and(|o| inner.cfg.origin.allows(o))
    {
        return Err(ApiError::Forbidden);
    }
    let reads = matches!(*req.method(), Method::GET | Method::HEAD);
    // Another site cannot send this header without a CORS preflight, which
    // always fails here.
    if !reads && headers.get(APP_HEADER).is_none_or(|v| v != "1") {
        return Err(ApiError::Forbidden);
    }
    let cookies = inner.jar().read(headers);
    let cost = match req.uri().path() {
        "/api/me" if reads && cookies.session.is_none() => Cost::Free,
        "/api/auth/google" => Cost::SignIn,
        _ => Cost::Normal,
    };
    let browser = cookies.session.or(cookies.guest).map(|t| t.hash());
    if inner.limits.allow(browser, cost) {
        Ok(())
    } else {
        Err(ApiError::RateLimited)
    }
}

impl Inner {
    /// For a request of a user, who waits for the answer.
    async fn conn(&self) -> Result<PoolConnection<Postgres>, ApiError> {
        let db = self.db.as_ref().ok_or(ApiError::Unavailable)?;
        let conn = db.conn(DB_WAIT).await?;
        if !self.tracks().is_empty() {
            self.db_awake.notify_one();
        }
        Ok(conn)
    }

    /// The signed-in user, for requests that need one.
    async fn user(
        &self,
        headers: &HeaderMap,
    ) -> Result<(PoolConnection<Postgres>, User), ApiError> {
        let session = self.jar().read(headers).session;
        let session = session.ok_or(ApiError::NotSignedIn)?;
        let mut conn = self.conn().await?;
        let user = people::user_of_session(&mut conn, &session.hash()).await?;
        Ok((conn, user.ok_or(ApiError::NotSignedIn)?))
    }

    fn me(&self, user: Option<User>) -> Json<Me> {
        Json(Me {
            user: user.map(|u| PublicUser {
                name: u.name,
                picture: u.picture,
                since: iso(u.created_at),
            }),
            // Accounts need the database.
            google_client_id: self
                .cfg
                .google_client_id
                .clone()
                .filter(|_| self.db.is_some()),
            saving: self.db.is_some(),
        })
    }
}

fn cookies<const N: usize>(
    list: [HeaderValue; N],
) -> AppendHeaders<[(HeaderName, HeaderValue); N]> {
    AppendHeaders(list.map(|value| (header::SET_COOKIE, value)))
}

fn parse<T: DeserializeOwned>(body: Body) -> Result<T, ApiError> {
    let body = body.map_err(|_| ApiError::BadRequest)?;
    serde_json::from_slice(&body).map_err(|_| ApiError::BadRequest)
}

async fn me(State(inner): App, headers: HeaderMap) -> Result<Response, ApiError> {
    let jar = inner.jar();
    let sent = jar.read(&headers);
    let guest = sent.guest.unwrap_or_else(Token::random);
    if let Some(session) = sent.session.filter(|_| inner.db.is_some()) {
        let mut conn = inner.conn().await?;
        if let Some(user) = people::user_of_session(&mut conn, &session.hash()).await? {
            let set = cookies([jar.set_guest(&guest)]);
            return Ok((set, inner.me(Some(user))).into_response());
        }
        // The session ended. The old guest id belongs to that account.
        let set = cookies([jar.clear_session(), jar.set_guest(&Token::random())]);
        return Ok((set, inner.me(None)).into_response());
    }
    Ok((cookies([jar.set_guest(&guest)]), inner.me(None)).into_response())
}

#[derive(Deserialize)]
struct Credential {
    credential: String,
}

async fn sign_in(State(inner): App, headers: HeaderMap, body: Body) -> Result<Response, ApiError> {
    let Credential { credential } = parse(body)?;
    let client_id = inner.cfg.google_client_id.as_deref();
    let client_id = client_id
        .filter(|_| inner.db.is_some())
        .ok_or(ApiError::Unavailable)?;
    let claims = match inner.keys.check(&credential, client_id).await {
        Ok(claims) => claims,
        Err(Reject::BadToken) => return Err(ApiError::BadToken),
        Err(Reject::Unavailable) => return Err(ApiError::Unavailable),
    };

    let jar = inner.jar();
    let sent = jar.read(&headers);
    let session = Token::random();
    let new_guest = Token::random();
    let name = claims.name.as_deref().and_then(clean_name);
    let picture = claims.picture.as_deref().and_then(clean_picture);
    let mut conn = inner.conn().await?;
    let new = NewSignIn {
        sub: &claims.sub,
        email: &claims.email,
        name: name.as_deref().unwrap_or(people::NAME_WHEN_DELETED),
        picture: picture.as_deref(),
        session: &session,
        old_session: sent.session.map(|t| t.hash()),
        guest: sent.guest.map(|t| t.hash()),
        new_guest: &new_guest,
    };
    let (user, switch_guest) = people::sign_in(&mut conn, new).await?;
    let guest = sent.guest.filter(|_| !switch_guest).unwrap_or(new_guest);
    let set = cookies([jar.set_session(&session), jar.set_guest(&guest)]);
    Ok((set, inner.me(Some(user))).into_response())
}

/// Works without the database too: the browser loses its only copy of the
/// session, and the unused row ends after its 30 days.
async fn log_out(State(inner): App, headers: HeaderMap) -> Response {
    let jar = inner.jar();
    let Some(session) = jar.read(&headers).session else {
        return inner.me(None).into_response();
    };
    if let Ok(mut conn) = inner.conn().await
        && let Err(e) = people::end_session(&mut conn, &session.hash()).await
    {
        tracing::warn!(reason = db::reason(&e), "session not removed");
    }
    // A new guest id, so the next person here does not play for this account.
    let set = cookies([jar.clear_session(), jar.set_guest(&Token::random())]);
    (set, inner.me(None)).into_response()
}

#[derive(Deserialize)]
struct NewName {
    name: String,
}

async fn rename(State(inner): App, headers: HeaderMap, body: Body) -> Result<Json<Me>, ApiError> {
    let NewName { name } = parse(body)?;
    let name = clean_name(&name).ok_or(ApiError::BadRequest)?;
    let (mut conn, mut user) = inner.user(&headers).await?;
    people::rename(&mut conn, user.id, &name).await?;
    user.name = name;
    Ok(inner.me(Some(user)))
}

async fn delete_me(State(inner): App, headers: HeaderMap) -> Result<Response, ApiError> {
    let (mut conn, user) = inner.user(&headers).await?;
    people::delete_user(&mut conn, user.id).await?;
    let jar = inner.jar();
    let set = cookies([jar.clear_session(), jar.set_guest(&Token::random())]);
    Ok((StatusCode::NO_CONTENT, set).into_response())
}

fn hashes(inner: &Inner, headers: &HeaderMap) -> (Option<Hash>, Option<Hash>) {
    let sent = inner.jar().read(headers);
    (sent.session.map(|t| t.hash()), sent.guest.map(|t| t.hash()))
}

async fn my_stats(State(inner): App, headers: HeaderMap) -> Result<Json<Stats>, ApiError> {
    let (session, guest) = hashes(&inner, &headers);
    if session.is_none() && guest.is_none() {
        return Ok(Json(Stats::default()));
    }
    let mut conn = inner.conn().await?;
    let person = people::find_person(&mut conn, session, guest).await?;
    Ok(Json(stats::stats(&mut conn, person).await?))
}

#[derive(Deserialize)]
struct Page {
    before: Option<i64>,
    limit: Option<usize>,
}

async fn my_games(
    State(inner): App,
    headers: HeaderMap,
    page: Result<Query<Page>, QueryRejection>,
) -> Result<Json<HistoryPage>, ApiError> {
    let Query(page) = page.map_err(|_| ApiError::BadRequest)?;
    let limit = page.limit.unwrap_or(20).clamp(1, MAX_PAGE);
    let (session, guest) = hashes(&inner, &headers);
    if session.is_none() && guest.is_none() {
        return Ok(Json(HistoryPage::default()));
    }
    let mut conn = inner.conn().await?;
    let person = people::find_person(&mut conn, session, guest).await?;
    let games = stats::history(&mut conn, person, page.before, limit).await?;
    Ok(Json(games))
}

async fn my_rivals(State(inner): App, headers: HeaderMap) -> Result<Json<Vec<Rival>>, ApiError> {
    let (session, guest) = hashes(&inner, &headers);
    if session.is_none() && guest.is_none() {
        return Ok(Json(Vec::new()));
    }
    let mut conn = inner.conn().await?;
    let person = people::find_person(&mut conn, session, guest).await?;
    Ok(Json(rivals::rivals(&mut conn, person).await?))
}

/// Also works without a database: the board exists, but nobody has a result.
async fn daily_board(State(inner): App, headers: HeaderMap) -> Result<Json<Daily>, ApiError> {
    let now = SystemTime::now();
    if inner.db.is_none() {
        return Ok(Json(daily::empty(now)));
    }
    let (session, guest) = hashes(&inner, &headers);
    let mut conn = inner.conn().await?;
    if !daily::saved(&inner, session, guest).await {
        return Err(ApiError::Unavailable);
    }
    let person = if session.is_none() && guest.is_none() {
        Person::default()
    } else {
        people::find_person(&mut conn, session, guest).await?
    };
    Ok(Json(daily::board(&mut conn, person, now).await?))
}

#[derive(Deserialize)]
struct TrackBody {
    events: Vec<TrackEvent>,
}

#[derive(Deserialize)]
struct TrackEvent {
    name: String,
    value: Option<String>,
}

/// Same list as TRACK_NAMES in the contract.
const TRACK_NAMES: [&str; 21] = [
    "visit",
    "tutorial_start",
    "tutorial_step",
    "tutorial_finish",
    "tutorial_skip",
    "guide_open",
    "bot_game_start",
    "local_game_start",
    "room_create",
    "room_join",
    "share_tap",
    "game_leave",
    "rematch_tap",
    "sign_in_tap",
    "share_card",
    "daily_start",
    "daily_finish",
    "install_shown",
    "install_done",
    "offline_game_start",
    "language",
];

/// Only keeps the rows in memory: a visit alone must not wake the database.
async fn track(State(inner): App, headers: HeaderMap, body: Body) -> Result<StatusCode, ApiError> {
    let TrackBody { events } = parse(body)?;
    if events.len() > MAX_TRACK_EVENTS || !events.iter().all(|e| is_plain(e.value.as_deref())) {
        return Err(ApiError::BadRequest);
    }
    let guest = inner.jar().read(&headers).guest.map(|t| t.hash());
    let device = device_class(&headers);
    let day = today();
    let new: Vec<Track> = events
        .into_iter()
        .map(|e| {
            let name = TRACK_NAMES.into_iter().find(|&n| n == e.name)?;
            Some(Track {
                guest,
                day,
                name,
                value: e.value,
                device,
            })
        })
        .collect::<Option<_>>()
        .ok_or(ApiError::BadRequest)?;
    if inner.db.is_some() {
        let mut rows = inner.tracks();
        let room = MAX_TRACKS.saturating_sub(rows.len());
        rows.extend(new.into_iter().take(room));
        if rows.len() >= MANY_TRACKS {
            inner.db_awake.notify_one();
        }
    }
    Ok(StatusCode::NO_CONTENT)
}

/// A step number, a bot level or a share method. Without spaces and "@" it
/// can hardly be personal data.
fn is_plain(value: Option<&str>) -> bool {
    value.is_none_or(|v| {
        v.len() <= MAX_TRACK_VALUE
            && v.bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
    })
}

/// Only this class is kept of the browser's description.
fn device_class(headers: &HeaderMap) -> &'static str {
    let agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    let has = |word| agent.contains(word);
    if has("iPad") || has("Tablet") || (has("Android") && !has("Mobile")) {
        "tablet"
    } else if has("Mobi") || has("iPhone") {
        "phone"
    } else {
        "desktop"
    }
}
