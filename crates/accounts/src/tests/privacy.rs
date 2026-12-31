use std::{
    io::Write,
    sync::{Arc, Mutex},
};

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::site::{Site, bot, game, human};

/// What the tunnel and the browser send about a person.
const TELLING: [(&str, &str); 5] = [
    ("cf-connecting-ip", "203.0.113.77"),
    ("x-forwarded-for", "203.0.113.77, 198.51.100.9"),
    ("cf-ipcountry", "ZZ"),
    ("referer", "https://secret-referrer.example/"),
    (
        "user-agent",
        "Mozilla/5.0 (Linux; Android 15; UniquePhone 9) AppleWebKit/537.36 Mobile Safari/537.36",
    ),
];

async fn track(b: &mut super::site::Browser, body: Value) {
    let (status, _) = b.send("POST", "/api/track", &body.to_string()).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn no_address_and_only_the_device_class_is_stored() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.headers.extend(TELLING);
    b.get("/api/me").await;
    track(
        &mut b,
        json!({"events": [{"name": "visit"}, {"name": "tutorial_step", "value": "3"}]}),
    )
    .await;
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    site.play(game(vec![human(0, "Asha", id), bot(2, "easy")], &[0, 2]))
        .await;
    b.get("/api/me/stats").await;
    site.wait_for("track_events", 2).await;

    let rows: Value = sqlx::query_scalar(
        "SELECT jsonb_agg(to_jsonb(t) - 'id' - 'guest_id' ORDER BY id) FROM track_events t",
    )
    .fetch_one(&site.db)
    .await
    .unwrap();
    let day = crate::save::today().to_string();
    assert_eq!(
        rows,
        json!([
            {"day": day, "name": "visit", "value": null, "device": "phone"},
            {"day": day, "name": "tutorial_step", "value": "3", "device": "phone"},
        ])
    );
    let dump = site.dump().await;
    for text in [
        "203.0.113",
        "198.51.100",
        "Mozilla",
        "UniquePhone",
        "secret-referrer",
        "ZZ",
    ] {
        assert!(!dump.contains(text), "{text} is in the database");
    }
    // Cookies are stored only as hashes.
    for value in b.cookies.values() {
        assert!(!dump.contains(value.as_str()));
    }
    let inet = "SELECT count(*) FROM information_schema.columns
                WHERE table_schema = 'public' AND udt_name IN ('inet', 'cidr')";
    assert_eq!(site.number(inet).await, 0);
    site.done().await;
}

#[tokio::test]
async fn device_classes() {
    let Some(site) = Site::start().await else {
        return;
    };
    let agents = [
        (
            "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148",
            "phone",
        ),
        (
            "Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) Mobile/15E148",
            "tablet",
        ),
        (
            "Mozilla/5.0 (Linux; Android 15; SM-X200) Safari/537.36",
            "tablet",
        ),
        (
            "Mozilla/5.0 (Linux; Android 15) Mobile Safari/537.36",
            "phone",
        ),
        ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "desktop"),
        ("", "desktop"),
    ];
    for (agent, _) in agents {
        let mut b = site.browser();
        b.headers.push(("user-agent", agent));
        track(&mut b, json!({"events": [{"name": "visit"}]})).await;
    }
    assert_eq!(
        site.count("track_events").await,
        0,
        "a visit alone writes nothing"
    );
    site.accounts.shutdown().await;
    let stored: Vec<String> = sqlx::query_scalar("SELECT device FROM track_events ORDER BY id")
        .fetch_all(&site.db)
        .await
        .unwrap();
    assert_eq!(stored, agents.map(|(_, class)| class));
    site.done().await;
}

#[tokio::test]
async fn deleting_an_account_removes_the_person() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut ben = site.browser();
    ben.sign_in("8", "Ben").await;
    let mut b = site.browser();
    b.get("/api/me").await;
    b.sign_in("7", "Asha Rao").await;
    let id = b.identity(&site.accounts);
    let both = || {
        let ben = human(2, "Ben", ben.identity(&site.accounts));
        game(vec![human(0, "Asha Rao", id.clone()), ben], &[0, 2])
    };
    let (first, late) = (both(), both());
    track(&mut b, json!({"events": [{"name": "visit"}]})).await;
    site.play(first).await;
    site.wait_for("track_events", 1).await;
    // Still in memory when the account is deleted.
    let mut twin = b.clone();
    track(&mut twin, json!({"events": [{"name": "share_tap"}]})).await;

    let mut repeat = b.clone();
    let (status, body) = b.send("DELETE", "/api/me", "").await;
    assert_eq!((status, body), (StatusCode::NO_CONTENT, Value::Null));
    assert!(!b.cookies.contains_key("trapludo_session"));
    // The answer got lost and the person taps again.
    let (status, body) = repeat.send("DELETE", "/api/me", "").await;
    assert_eq!(
        (status, body),
        (StatusCode::UNAUTHORIZED, json!({"error": "not_signed_in"}))
    );

    // This game was running during the deletion.
    site.play(late).await;
    let dump = site.dump().await;
    for text in ["Asha", "7@mail.example", "share_tap"] {
        assert!(!dump.contains(text), "{text} is still stored");
    }
    assert_eq!(site.count("users").await, 1);
    assert_eq!(site.count("sessions").await, 1);
    assert_eq!(site.count("track_events").await, 0);
    let linked = "SELECT count(*) FROM game_players WHERE seat = 0
                  AND (user_id IS NOT NULL OR guest_id IS NOT NULL)";
    assert_eq!(site.number(linked).await, 0);
    assert_eq!(b.get("/api/me/stats").await["total"]["games"], 0);

    // The other player keeps the games.
    let history = ben.get("/api/me/games").await;
    assert_eq!(history["games"].as_array().unwrap().len(), 2);
    assert_eq!(history["games"][1]["players"][0]["name"], "Player");
    assert_eq!(history["games"][1]["players"][1]["name"], "Ben");
    // Signing in again is a new start.
    b.sign_in("7", "Asha Rao").await;
    assert_eq!(b.get("/api/me/stats").await["total"]["games"], 0);
    site.done().await;
}

#[tokio::test]
async fn old_rows_are_removed_after_180_days() {
    let Some(site) = Site::start().await else {
        return;
    };
    let (mut old, mut new) = (site.browser(), site.browser());
    for (b, name) in [(&mut old, "Oldie"), (&mut new, "Newbie")] {
        b.get("/api/me").await;
        track(
            b,
            json!({"events": [{"name": "visit"}, {"name": "guide_open"}]}),
        )
        .await;
        let id = b.identity(&site.accounts);
        site.play(game(vec![human(0, name, id), bot(2, "easy")], &[0, 2]))
            .await;
    }
    site.wait_for("track_events", 4).await;
    let of = "(SELECT guest_id FROM game_players WHERE name = 'Oldie')";
    site.run(&format!(
        "UPDATE guests SET last_seen_at = now() - interval '181 days' WHERE id = {of}"
    ))
    .await;
    site.run("UPDATE track_events SET day = current_date - 181 WHERE name = 'visit'")
        .await;
    site.run("UPDATE track_events SET day = current_date - 180 WHERE name = 'guide_open'")
        .await;
    let mut conn = site.db.acquire().await.unwrap();
    crate::save::remove_old(&mut conn).await.unwrap();
    drop(conn);
    // The old guest's rows went with the guest, and the new guest keeps the
    // one that is exactly 180 days old.
    assert_eq!(site.count("track_events").await, 1);
    assert_eq!(site.count("guests").await, 1);
    let dump = site.dump().await;
    assert!(!dump.contains("Oldie") && dump.contains("Newbie"));
    assert_eq!(site.count("games").await, 2);
    assert_eq!(new.get("/api/me/stats").await["total"]["games"], 1);
    assert_eq!(old.get("/api/me/stats").await["total"]["games"], 0);
    site.done().await;
}

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<u8>>>);

impl Write for Log {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// Everything runs on this thread, so the log of all tasks is seen.
#[tokio::test]
async fn logs_hold_nothing_personal() {
    let log = Log::default();
    let writer = log.clone();
    let subscriber = tracing_subscriber::fmt()
        .with_max_level(tracing::Level::DEBUG)
        .with_writer(move || writer.clone())
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.headers.extend(TELLING);
    b.sign_in("70017", "Asha Rao").await;
    b.send("PATCH", "/api/me", r#"{"name":"Zebra"}"#).await;
    let id = b.identity(&site.accounts);
    let mut broken = game(vec![human(0, "Zebra", id.clone()), bot(2, "easy")], &[0, 2]);
    broken.players[1].seat = 0;
    site.accounts.record(broken);
    site.play(game(vec![human(0, "Zebra", id), bot(2, "easy")], &[0, 2]))
        .await;
    site.run("ALTER TABLE users RENAME COLUMN email TO e").await;
    let body = json!({"credential": super::fake_google::token(
        &super::fake_google::claims("70018", "Quokka"))});
    let (status, _) = b.send("POST", "/api/auth/google", &body.to_string()).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    let secrets: Vec<String> = b.cookies.values().cloned().collect();
    site.done().await;

    let text = String::from_utf8(log.0.lock().unwrap().clone()).unwrap();
    assert!(text.contains("game dropped, not saved") && text.contains("SQLSTATE 23505"));
    assert!(text.contains("database request failed") && text.contains("SQLSTATE 42703"));
    for word in [
        "Asha",
        "Zebra",
        "Quokka",
        "70017",
        "70018",
        "mail.example",
        "203.0.113",
        "UniquePhone",
        "postgres:test",
        "eyJ",
    ] {
        assert!(!text.contains(word), "{word} is in the log:\n{text}");
    }
    for value in secrets {
        assert!(!text.contains(&value));
    }
}
