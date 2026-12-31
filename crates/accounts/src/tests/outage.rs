//! The database is asleep, stops and starts again.

use std::{
    process::Command,
    time::{Duration, Instant},
};

use axum::http::StatusCode;
use serde_json::json;
use tokio::{
    net::{TcpListener, TcpStream},
    task::{JoinHandle, JoinSet},
    time::sleep,
};

use super::{
    fake_google::KeyServer,
    site::{Site, bot, config, game, human, server_url},
};
use crate::{Accounts, GameRecord, Identity};

/// Stands between the site and Postgres, and can refuse connections.
struct Proxy {
    port: u16,
    target: String,
    task: Option<JoinHandle<()>>,
}

impl Proxy {
    async fn new() -> Option<Self> {
        let url = server_url()?;
        let host = url.split('@').nth(1)?.split('/').next()?.to_owned();
        assert!(
            !host.is_empty(),
            "the proxy needs a database address with a TCP port"
        );
        let port = TcpListener::bind("127.0.0.1:0")
            .await
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        Some(Self {
            port,
            target: host,
            task: None,
        })
    }

    async fn up(&mut self) {
        let listener = TcpListener::bind(("127.0.0.1", self.port)).await.unwrap();
        let target = self.target.clone();
        self.task = Some(tokio::spawn(async move {
            let mut open = JoinSet::new();
            while let Ok((mut a, _)) = listener.accept().await {
                let target = target.clone();
                open.spawn(async move {
                    let mut b = TcpStream::connect(target).await.unwrap();
                    let _ = tokio::io::copy_bidirectional(&mut a, &mut b).await;
                });
            }
        }));
    }

    /// Also cuts the open connections.
    async fn down(&mut self) {
        let task = self.task.take().unwrap();
        task.abort();
        let _ = task.await;
    }

    async fn site(&self) -> Site {
        let (target, own) = (self.target.clone(), format!("127.0.0.1:{}", self.port));
        Site::start_at(|url| url.replace(&target, &own))
            .await
            .unwrap()
    }
}

fn one_game(id: Identity) -> GameRecord {
    game(vec![human(0, "Asha", id), bot(2, "easy")], &[0, 2])
}

#[tokio::test]
async fn starts_and_answers_while_the_database_sleeps() {
    let Some(mut proxy) = Proxy::new().await else {
        return;
    };
    let start = Instant::now();
    let site = proxy.site().await;
    let mut b = site.browser();
    let asked = Instant::now();
    assert_eq!(b.get("/api/me").await["saving"], true);
    assert!(
        asked.elapsed() < Duration::from_millis(100),
        "no database for a visitor"
    );
    let id = b.identity(&site.accounts);
    site.accounts.record(one_game(id));

    let asked = Instant::now();
    let (status, body) = b.send("GET", "/api/me/stats", "").await;
    assert_eq!(
        (status, body),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"error": "unavailable"})
        )
    );
    let waited = asked.elapsed();
    assert!(
        waited > Duration::from_secs(4) && waited < Duration::from_secs(7),
        "{waited:?}"
    );

    // It wakes while someone is waiting.
    let mut waiting = b.clone();
    let answer = tokio::spawn(async move { waiting.get("/api/me/stats").await });
    sleep(Duration::from_secs(2)).await;
    proxy.up().await;
    answer.await.unwrap();
    site.wait_for("games", 1).await;
    assert_eq!(b.get("/api/me/stats").await["total"]["wins"], 1);
    assert!(start.elapsed() < Duration::from_secs(40));
    site.done().await;
}

#[tokio::test]
async fn survives_a_stop_during_use() {
    let Some(mut proxy) = Proxy::new().await else {
        return;
    };
    proxy.up().await;
    let site = proxy.site().await;
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    site.play(one_game(id.clone())).await;
    for round in 1..=2 {
        proxy.down().await;
        for _ in 0..3 {
            site.accounts.record(one_game(id.clone()));
        }
        let mut waiting = b.clone();
        let answer = tokio::spawn(async move { waiting.get("/api/me").await });
        sleep(Duration::from_millis(1500)).await;
        proxy.up().await;
        assert_eq!(answer.await.unwrap()["user"]["name"], "Asha");
        site.wait_for("games", 1 + 3 * round).await;
    }
    assert_eq!(b.get("/api/me/stats").await["total"]["wins"], 7);
    site.done().await;
}

/// Accepts connections and never answers.
#[tokio::test]
async fn a_hanging_database_does_not_hang_the_site() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let google = KeyServer::start().await;
    let url = format!("postgresql://u:p@127.0.0.1:{port}/d");
    let accounts = Accounts::start(config(&url, &google));
    let mut b = super::site::Browser::new(accounts.router());
    b.get("/api/me").await;
    let asked = Instant::now();
    let (status, _) = b.send("GET", "/api/me/stats", "").await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert!(asked.elapsed() < Duration::from_secs(7));
    // The queue is bounded and never waits.
    let asked = Instant::now();
    for _ in 0..1000 {
        accounts.record(one_game(Identity::default()));
    }
    assert!(asked.elapsed() < Duration::from_secs(1));
    let asked = Instant::now();
    accounts.shutdown().await;
    assert!(asked.elapsed() < Duration::from_secs(7));
    drop(listener);
}

#[tokio::test]
async fn shutdown_saves_what_is_queued() {
    let Some(site) = Site::start().await else {
        return;
    };
    for _ in 0..50 {
        site.accounts.record(one_game(Identity::default()));
    }
    site.accounts.shutdown().await;
    assert_eq!(site.count("games").await, 50);
    site.done().await;
}

/// Two servers start at the same time with an empty database.
#[tokio::test]
async fn the_schema_is_created_once() {
    let Some(site) = Site::start().await else {
        return;
    };
    let others: Vec<_> = (0..4)
        .map(|_| Accounts::start(config(&site.db_url, &site.google)))
        .collect();
    for accounts in others.iter().chain([&site.accounts]) {
        accounts.record(one_game(Identity::default()));
    }
    for accounts in &others {
        accounts.shutdown().await;
    }
    site.wait_for("games", 5).await;
    assert_eq!(site.count("schema_version").await, 1);
    site.done().await;
}

/// Run alone: `cargo test -p accounts -- --ignored real_postgres_restart`.
/// Stops Postgres inside the container trap-ludo-test-pg.
#[tokio::test]
#[ignore]
async fn real_postgres_restart() {
    let Some(site) = Site::start().await else {
        return;
    };
    let docker = |script: &str| {
        let done = Command::new("docker")
            .args(["exec", "trap-ludo-test-pg", "sh", "-c", script])
            .output()
            .unwrap();
        assert!(done.status.success(), "{done:?}");
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    site.play(one_game(id.clone())).await;
    docker("touch /tmp/down && su postgres -c 'pg_ctl stop -m fast -D /var/lib/postgresql/data'");
    site.accounts.record(one_game(id));
    let mut waiting = b.clone();
    let answer = tokio::spawn(async move { waiting.get("/api/me/stats").await });
    sleep(Duration::from_secs(2)).await;
    docker("rm /tmp/down");
    assert!(answer.await.unwrap()["total"]["wins"].as_i64().unwrap() >= 1);
    sleep(Duration::from_secs(2)).await;
    site.wait_for("games", 2).await;
    assert_eq!(b.get("/api/me/stats").await["total"]["wins"], 2);
    site.done().await;
}

/// Takes over a minute: `cargo test -p accounts -- --ignored idle`.
#[tokio::test]
#[ignore]
async fn idle_connections_are_closed() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let open = "SELECT count(*) FROM pg_stat_activity
                WHERE application_name = 'trap-ludo' AND datname = current_database()";
    assert!(site.number(open).await >= 1);
    sleep(Duration::from_secs(62)).await;
    assert_eq!(site.number(open).await, 0);
    site.done().await;
}
