//! A site with its own empty database, browsers, and games to save.

use std::{
    collections::BTreeMap,
    env,
    io::Write,
    time::{Duration, Instant, SystemTime},
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{HeaderMap, Request, StatusCode, header},
};
use engine::{Event, Options, Seat, TrapKind};
use serde_json::{Value, json};
use sqlx::{Connection, PgConnection, PgPool, postgres::PgPoolOptions};
use tower::ServiceExt;

use super::fake_google::{CLIENT_ID, KeyServer, claims, token};
use crate::{
    Accounts, GameMode, GameRecord, Identity, PlayerRecord, TimedEvent,
    config::{Config, parse_database_url},
    cookies::random_bytes,
};

/// The address of the test server, or a message that the test did not run.
pub fn server_url() -> Option<String> {
    let url = env::var("TEST_DATABASE_URL").ok().filter(|u| !u.is_empty());
    if url.is_none() {
        // Written directly, because the test runner hides `eprintln!`.
        let name = std::thread::current().name().unwrap_or("test").to_owned();
        let _ = writeln!(
            std::io::stderr(),
            "SKIPPED {name}: TEST_DATABASE_URL is not set"
        );
    }
    url
}

async fn connect(url: &str) -> PgConnection {
    let options = parse_database_url(url).unwrap();
    PgConnection::connect_with(&options).await.unwrap()
}

pub struct Site {
    pub accounts: Accounts,
    /// A direct connection, to look into the database.
    pub db: PgPool,
    pub google: KeyServer,
    pub db_url: String,
    server: String,
    name: String,
}

pub fn config(db_url: &str, google: &KeyServer) -> Config {
    let mut cfg = Config::from_lookup(|name| match name {
        "DATABASE_URL" => Some(db_url.into()),
        "GOOGLE_CLIENT_ID" => Some(CLIENT_ID.into()),
        _ => None,
    })
    .unwrap();
    cfg.google_keys_url = google.url.clone();
    cfg
}

impl Site {
    pub async fn start() -> Option<Self> {
        Self::start_at(|url| url).await
    }

    /// `address` can put a proxy between the site and its database.
    pub async fn start_at(address: impl FnOnce(String) -> String) -> Option<Self> {
        let server = server_url()?;
        let name = format!("t_{:032x}", u128::from_le_bytes(random_bytes()));
        let mut admin = connect(&server).await;
        let create = format!("CREATE DATABASE {name}");
        sqlx::query(&create).execute(&mut admin).await.unwrap();
        let (address_part, query) = server.split_once('?').unwrap_or((&server, ""));
        let (base, _) = address_part.rsplit_once('/').unwrap();
        let db_url = format!("{base}/{name}?{query}");
        let google = KeyServer::start().await;
        let pool = PgPoolOptions::new().max_connections(2);
        Some(Self {
            accounts: Accounts::start(config(&address(db_url.clone()), &google)),
            db: pool.connect_lazy_with(parse_database_url(&db_url).unwrap()),
            google,
            db_url,
            server,
            name,
        })
    }

    pub fn browser(&self) -> Browser {
        Browser::new(self.accounts.router())
    }

    /// Saves a game and waits until it is stored.
    pub async fn play(&self, game: GameRecord) {
        let before = self.count("games").await;
        self.accounts.record(game);
        self.wait_for("games", before + 1).await;
    }

    /// 0 while the table does not exist yet. Asking for the table first would
    /// be a race with the server that is just creating it.
    pub async fn count(&self, table: &str) -> i64 {
        let sql = format!("SELECT count(*) FROM {table}");
        match sqlx::query_scalar(&sql).fetch_one(&self.db).await {
            Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("42P01") => 0,
            rows => rows.unwrap(),
        }
    }

    pub async fn number(&self, sql: &str) -> i64 {
        sqlx::query_scalar(sql).fetch_one(&self.db).await.unwrap()
    }

    pub async fn run(&self, sql: &str) {
        sqlx::query(sql).execute(&self.db).await.unwrap();
    }

    pub async fn wait_for(&self, table: &str, rows: i64) {
        let start = Instant::now();
        while self.count(table).await != rows {
            assert!(
                start.elapsed() < Duration::from_secs(20),
                "{table}: not {rows} rows"
            );
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    /// Every stored value of every table as text.
    pub async fn dump(&self) -> String {
        let tables: Vec<String> = sqlx::query_scalar(
            "SELECT table_name::text FROM information_schema.tables WHERE table_schema = 'public'",
        )
        .fetch_all(&self.db)
        .await
        .unwrap();
        assert!(tables.len() >= 7);
        let mut all = String::new();
        for table in tables {
            let sql = format!("SELECT coalesce(string_agg(t::text, E'\\n'), '') FROM {table} t");
            let text: String = sqlx::query_scalar(&sql).fetch_one(&self.db).await.unwrap();
            all += &format!("== {table}\n{text}\n");
        }
        all
    }

    /// A site on a database that is prepared first.
    pub async fn start_on(sql: &str) -> Option<Self> {
        let mut site = Self::start_at(|_| "postgresql://u:p@127.0.0.1:1/none".into()).await?;
        sqlx::raw_sql(sql).execute(&site.db).await.unwrap();
        site.accounts = Accounts::start(config(&site.db_url, &site.google));
        Some(site)
    }

    pub async fn done(self) {
        self.accounts.shutdown().await;
        self.db.close().await;
        let mut admin = connect(&self.server).await;
        let drop = format!("DROP DATABASE {} WITH (FORCE)", self.name);
        sqlx::query(&drop).execute(&mut admin).await.unwrap();
    }
}

/// Keeps cookies like a real one and sends what the web client sends.
#[derive(Clone)]
pub struct Browser {
    router: Router,
    pub cookies: BTreeMap<String, String>,
    pub headers: Vec<(&'static str, &'static str)>,
}

impl Browser {
    pub fn new(router: Router) -> Self {
        Self {
            router,
            cookies: BTreeMap::new(),
            headers: vec![("x-trap-ludo", "1")],
        }
    }

    pub async fn send(&mut self, method: &str, path: &str, body: &str) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(path);
        for (name, value) in &self.headers {
            req = req.header(*name, *value);
        }
        if !self.cookies.is_empty() {
            req = req.header(header::COOKIE, self.cookie_line());
        }
        let req = req.body(Body::from(body.to_owned())).unwrap();
        let res = self.router.clone().oneshot(req).await.unwrap();
        assert_eq!(res.headers()[header::CACHE_CONTROL], "no-store", "{path}");
        for line in res.headers().get_all(header::SET_COOKIE) {
            let line = line.to_str().unwrap();
            assert!(line.contains("; HttpOnly; SameSite=Lax"), "{line}");
            let (name, rest) = line.split_once('=').unwrap();
            let value = rest.split(';').next().unwrap();
            if value.is_empty() {
                self.cookies.remove(name);
            } else {
                self.cookies.insert(name.into(), value.into());
            }
        }
        let status = res.status();
        let body = to_bytes(res.into_body(), 1 << 20).await.unwrap();
        let json = if body.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&body).unwrap()
        };
        (status, json)
    }

    fn cookie_line(&self) -> String {
        let pairs: Vec<_> = self
            .cookies
            .iter()
            .map(|(n, v)| format!("{n}={v}"))
            .collect();
        pairs.join("; ")
    }

    pub async fn get(&mut self, path: &str) -> Value {
        let (status, body) = self.send("GET", path, "").await;
        assert_eq!(status, StatusCode::OK, "{path}: {body}");
        body
    }

    pub async fn sign_in(&mut self, sub: &str, name: &str) -> Value {
        let body = json!({"credential": token(&claims(sub, name))}).to_string();
        let (status, me) = self.send("POST", "/api/auth/google", &body).await;
        assert_eq!(status, StatusCode::OK, "{me}");
        me
    }

    /// As the server gets it at the WebSocket upgrade.
    pub fn identity(&self, accounts: &Accounts) -> Identity {
        let mut headers = HeaderMap::new();
        headers.insert(header::COOKIE, self.cookie_line().parse().unwrap());
        accounts.identify(&headers)
    }
}

pub fn human(seat: Seat, name: &str, identity: Identity) -> PlayerRecord {
    PlayerRecord {
        seat,
        name: name.into(),
        bot: None,
        identity: Some(identity),
        autopilot_turns: 0,
        left_early: false,
    }
}

pub fn bot(seat: Seat, level: &str) -> PlayerRecord {
    PlayerRecord {
        seat,
        name: format!("Bot {seat}"),
        bot: Some(level.into()),
        identity: None,
        autopilot_turns: 0,
        left_early: false,
    }
}

/// A finished online game of 100 seconds. `ranking` is best first.
pub fn game(players: Vec<PlayerRecord>, ranking: &[Seat]) -> GameRecord {
    let ended_at = SystemTime::now();
    GameRecord {
        mode: GameMode::Online,
        game_no: 1,
        started_at: ended_at - Duration::from_secs(100),
        ended_at,
        finished: true,
        players,
        options: Options::default(),
        markers: vec![
            (0, [5, 7, 9], 1, TrapKind::Home),
            (2, [31, 33, 35], 0, TrapKind::Home),
        ],
        events: events(&[
            Event::PlacementDone,
            Event::Won {
                seat: ranking[0],
                seats: ranking[..1].to_vec(),
            },
        ]),
        ranking: ranking.to_vec(),
        winners: ranking[..1].to_vec(),
    }
}

pub fn events(list: &[Event]) -> Vec<TimedEvent> {
    (0..)
        .zip(list)
        .map(|(ms, event)| TimedEvent {
            ms,
            event: event.clone(),
        })
        .collect()
}
