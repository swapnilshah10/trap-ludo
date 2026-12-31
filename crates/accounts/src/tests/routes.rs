use axum::http::StatusCode;
use serde_json::{Value, json};

use super::{
    fake_google::{CLIENT_ID, KeyServer, claims, token},
    site::{Browser, Site, bot, config, game, human},
};
use crate::{Accounts, config::Config};

fn error(name: &str) -> Value {
    json!({ "error": name })
}

fn without_database() -> Accounts {
    Accounts::start(
        Config::from_lookup(|n| (n == "GOOGLE_CLIENT_ID").then(|| CLIENT_ID.into())).unwrap(),
    )
}

#[tokio::test]
async fn without_a_database_guests_can_play() {
    for accounts in [Accounts::default(), without_database()] {
        let mut b = Browser::new(accounts.router());
        let me = b.get("/api/me").await;
        assert_eq!(
            me,
            json!({"user": null, "google_client_id": null, "saving": false})
        );
        let first = b.cookies.clone();
        assert_eq!(first.len(), 1);
        b.get("/api/me").await;
        assert_eq!(b.cookies, first, "the guest id stays");
        let id = b.identity(&accounts);
        assert!(id.guest_hash.is_some() && id.session_hash.is_none());
        accounts.record(game(vec![human(0, "A", id), bot(2, "easy")], &[0, 2]));
        let (status, body) = b.send("GET", "/api/me/stats", "").await;
        assert_eq!(
            (status, body),
            (StatusCode::SERVICE_UNAVAILABLE, error("unavailable"))
        );
        let (status, _) = b
            .send("POST", "/api/track", r#"{"events":[{"name":"visit"}]}"#)
            .await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let (status, _) = b
            .send("POST", "/api/auth/google", r#"{"credential":"x"}"#)
            .await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        accounts.shutdown().await;
    }
}

#[tokio::test]
async fn requests_from_other_sites_are_refused() {
    let accounts = without_database();
    let mut b = Browser::new(accounts.router());
    let body = r#"{"events":[]}"#;
    b.headers = vec![];
    for (method, path) in [
        ("POST", "/api/track"),
        ("POST", "/api/auth/google"),
        ("POST", "/api/auth/logout"),
        ("PATCH", "/api/me"),
        ("DELETE", "/api/me"),
    ] {
        let (status, answer) = b.send(method, path, body).await;
        assert_eq!(
            (status, answer),
            (StatusCode::FORBIDDEN, error("bad_request")),
            "{path}"
        );
    }
    b.headers = vec![("x-trap-ludo", "1"), ("origin", "https://evil.example")];
    assert_eq!(
        b.send("POST", "/api/track", body).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(b.send("GET", "/api/me", "").await.0, StatusCode::FORBIDDEN);
    b.headers = vec![("x-trap-ludo", "1"), ("origin", "http://localhost:5090")];
    assert_eq!(
        b.send("POST", "/api/track", body).await.0,
        StatusCode::NO_CONTENT
    );
    // A CORS preflight fails, so another site can never send the app header.
    b.headers = vec![("origin", "https://evil.example")];
    assert_eq!(
        b.send("OPTIONS", "/api/me", "").await.0,
        StatusCode::FORBIDDEN
    );
}

#[tokio::test]
async fn bad_requests_and_limits() {
    let accounts = without_database();
    let mut b = Browser::new(accounts.router());
    b.get("/api/me").await;
    let many = json!({"events": vec![json!({"name": "visit"}); 21]}).to_string();
    let big = format!(r#"{{"events":[],"x":"{}"}}"#, "x".repeat(9000));
    for body in [
        "",
        "[]",
        r#"{"events":[{"name":"other"}]}"#,
        r#"{"events":[{"name":"visit","value":"abcdefghijklmnopqrstuvwxy"}]}"#,
        r#"{"events":[{"name":"visit","value":"me@mail.example"}]}"#,
        &many,
        &big,
    ] {
        let got = b.send("POST", "/api/track", body).await;
        assert_eq!(got, (StatusCode::BAD_REQUEST, error("bad_request")));
    }
    assert_eq!(
        b.send("GET", "/api/nothing", "").await.0,
        StatusCode::NOT_FOUND
    );

    let mut last = StatusCode::OK;
    for _ in 0..60 {
        last = b.send("POST", "/api/track", r#"{"events":[]}"#).await.0;
    }
    assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
    let mut other = Browser::new(accounts.router());
    other.get("/api/me").await;
    let (status, _) = other.send("POST", "/api/track", r#"{"events":[]}"#).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "others are not affected");
}

/// Every name in the contract is accepted.
#[tokio::test]
async fn track_names_match_the_contract() {
    let contract = include_str!("../../../../web/src/account/api-types.ts");
    let (_, list) = contract.split_once("TRACK_NAMES = [").unwrap();
    let (list, _) = list.split_once(']').unwrap();
    let names: Vec<_> = list.split('\'').skip(1).step_by(2).collect();
    assert_eq!(names.len(), 21);
    let events: Vec<_> = names
        .iter()
        .map(|n| json!({"name": n, "value": "step-1"}))
        .collect();
    let mut b = Browser::new(without_database().router());
    for events in events.chunks(20) {
        let (status, _) = b
            .send("POST", "/api/track", &json!({"events": events}).to_string())
            .await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
}

#[tokio::test]
async fn sign_in_rename_and_sign_out() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    let me = b.get("/api/me").await;
    assert_eq!(
        me,
        json!({"user": null, "google_client_id": CLIENT_ID, "saving": true})
    );

    let me = b.sign_in("7", "Asha Rao").await;
    assert_eq!(me["user"]["name"], "Asha Rao");
    assert_eq!(
        me["user"]["picture"],
        "https://lh3.googleusercontent.com/a/abc=s96-c"
    );
    let since = me["user"]["since"].as_str().unwrap();
    assert!(since.len() == 20 && since.ends_with('Z'), "{since}");
    assert!(!me.to_string().contains("mail.example"));
    assert_eq!(b.get("/api/me").await, me);

    let (status, me) = b
        .send("PATCH", "/api/me", r#"{"name":"  \u202eBoss\u0000 "}"#)
        .await;
    assert_eq!(
        (status, &me["user"]["name"]),
        (StatusCode::OK, &json!("Boss"))
    );
    let long = json!({"name": "x".repeat(40)}).to_string();
    let (_, me) = b.send("PATCH", "/api/me", &long).await;
    assert_eq!(me["user"]["name"], "x".repeat(16));
    b.send("PATCH", "/api/me", r#"{"name":"Boss"}"#).await;
    let got = b.send("PATCH", "/api/me", r#"{"name":" \u200b "}"#).await;
    assert_eq!(got, (StatusCode::BAD_REQUEST, error("bad_request")));

    // The chosen name stays, email and picture follow Google.
    let mut later = claims("7", "New Name");
    later["email"] = json!("new@mail.example");
    later["picture"] = json!("https://evil.example/x.png");
    let body = json!({"credential": token(&later)}).to_string();
    let old_session = b.cookies["trapludo_session"].clone();
    let (_, me) = b.send("POST", "/api/auth/google", &body).await;
    assert_eq!(me["user"]["name"], "Boss");
    assert_eq!(me["user"]["picture"], Value::Null);
    let email: String = sqlx::query_scalar("SELECT email FROM users")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert_eq!(email, "new@mail.example");
    assert_ne!(b.cookies["trapludo_session"], old_session);
    assert_eq!(
        site.count("sessions").await,
        1,
        "the old session of this browser ended"
    );

    let mut copy = b.clone();
    let (status, me) = b.send("POST", "/api/auth/logout", "").await;
    assert_eq!((status, &me["user"]), (StatusCode::OK, &Value::Null));
    assert!(!b.cookies.contains_key("trapludo_session"));
    assert_eq!(b.get("/api/me").await["user"], Value::Null);
    // A copied cookie is worth nothing now.
    assert_eq!(copy.get("/api/me").await["user"], Value::Null);
    assert!(!copy.cookies.contains_key("trapludo_session"));
    let got = b.send("PATCH", "/api/me", r#"{"name":"A"}"#).await;
    assert_eq!(got, (StatusCode::UNAUTHORIZED, error("not_signed_in")));
    site.done().await;
}

#[tokio::test]
async fn sign_in_can_be_repeated() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    let id = b.identity(&site.accounts);
    site.play(game(vec![human(0, "Asha", id), bot(2, "easy")], &[0, 2]))
        .await;
    let body = json!({"credential": token(&claims("7", "Asha"))}).to_string();
    // The first answer gets lost, so the browser still has its old cookies.
    let mut lost = b.clone();
    assert_eq!(
        lost.send("POST", "/api/auth/google", &body).await.0,
        StatusCode::OK
    );
    assert_eq!(
        b.send("POST", "/api/auth/google", &body).await.0,
        StatusCode::OK
    );
    assert_eq!(site.count("users").await, 1);
    assert_eq!(
        b.get("/api/me/stats").await["total"],
        json!({"games": 1, "wins": 1})
    );
    // Two at once, for a new person.
    let body = json!({"credential": token(&claims("8", "Ben"))}).to_string();
    let (mut one, mut two) = (site.browser(), site.browser());
    let (x, y) = tokio::join!(
        one.send("POST", "/api/auth/google", &body),
        two.send("POST", "/api/auth/google", &body)
    );
    assert_eq!((x.0, y.0), (StatusCode::OK, StatusCode::OK));
    assert_eq!(site.count("users").await, 2);
    site.done().await;
}

#[tokio::test]
async fn long_google_names_are_cut_between_characters() {
    let Some(site) = Site::start().await else {
        return;
    };
    let cases = [
        ("1", "Venkatanarasimharajuvaripeta Rao", "Venkatanarasimha"),
        ("2", "Fifteen letters👨‍👩‍👧 x", "Fifteen letters"),
        ("3", " \u{202e} ", "Player"),
    ];
    for (sub, google, ours) in cases {
        let me = site.browser().sign_in(sub, google).await;
        assert_eq!(me["user"]["name"], ours);
    }
    site.done().await;
}

#[tokio::test]
async fn bad_tokens_do_not_sign_in() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    let mut other = claims("7", "Asha");
    other["aud"] = json!("other");
    for bad in [token(&other), "x.y.z".into()] {
        let body = json!({"credential": bad}).to_string();
        let got = b.send("POST", "/api/auth/google", &body).await;
        assert_eq!(got, (StatusCode::UNAUTHORIZED, error("bad_token")));
    }
    assert!(b.cookies.is_empty());
    assert_eq!(site.count("users").await, 0);
    site.done().await;
}

#[tokio::test]
async fn sessions_end_after_30_days() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let days = "SELECT round(extract(epoch FROM expires_at - now()) / 86400)::bigint FROM sessions";
    assert_eq!(site.number(days).await, 30);
    let guest = b.cookies["trapludo_guest"].clone();
    site.run("UPDATE sessions SET expires_at = now() - interval '1 second'")
        .await;
    assert_eq!(b.get("/api/me").await["user"], Value::Null);
    assert!(!b.cookies.contains_key("trapludo_session"));
    assert_ne!(
        b.cookies["trapludo_guest"], guest,
        "new games are not the account's"
    );
    site.done().await;
}

#[tokio::test]
async fn https_cookies_have_the_host_prefix() {
    let Some(site) = Site::start().await else {
        return;
    };
    let google = KeyServer::start().await;
    let mut cfg = config(&site.db_url, &google);
    cfg.origin =
        Config::from_lookup(|n| (n == "PUBLIC_ORIGIN").then(|| "https://ludo.example".into()))
            .unwrap()
            .origin;
    let accounts = Accounts::start(cfg);
    let mut b = Browser::new(accounts.router());
    b.headers.push(("origin", "https://ludo.example"));
    b.sign_in("7", "Asha").await;
    let names: Vec<_> = b.cookies.keys().map(String::as_str).collect();
    assert_eq!(names, ["__Host-trapludo_guest", "__Host-trapludo_session"]);
    let id = b.identity(&accounts);
    assert!(id.guest_hash.is_some() && id.session_hash.is_some());
    accounts.shutdown().await;
    site.done().await;
}
