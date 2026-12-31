use std::time::{Duration, SystemTime};

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::site::{Browser, Site};
use crate::{
    Accounts, DailyRun, DailyStatus, Identity,
    daily::{self, board, daily_number},
    people::find_person,
};

fn run(identity: Identity, number: u32, rolls: u32) -> DailyRun {
    let ended_at = SystemTime::now();
    DailyRun {
        identity,
        number,
        rolls,
        started_at: ended_at - Duration::from_secs(90),
        ended_at,
    }
}

fn today() -> u32 {
    daily_number(SystemTime::now())
}

/// A person who only has a guest id.
fn guest(n: u8) -> Identity {
    Identity {
        session_hash: None,
        guest_hash: Some([n; 32]),
    }
}

impl Site {
    async fn stored(&self) -> Vec<(i32, i32)> {
        sqlx::query_as("SELECT number, rolls FROM daily_runs ORDER BY number, rolls")
            .fetch_all(&self.db)
            .await
            .unwrap()
    }

    /// The answer of GET /api/daily for this browser on another day.
    async fn board_on(&self, b: &Browser, number: u32) -> Value {
        let at = SystemTime::UNIX_EPOCH + Duration::from_secs(engine::daily_starts_at(number) + 5);
        let id = b.identity(&self.accounts);
        let mut conn = self.db.acquire().await.unwrap();
        let person = find_person(&mut conn, id.session_hash, id.guest_hash);
        let person = person.await.unwrap();
        serde_json::to_value(board(&mut conn, person, at).await.unwrap()).unwrap()
    }
}

#[tokio::test]
async fn without_a_database_the_board_exists() {
    let accounts = Accounts::default();
    let mut b = Browser::new(accounts.router());
    let d = b.get("/api/daily").await;
    assert_eq!(d["number"], today());
    assert_eq!(
        (&d["mine"], &d["streak"], &d["players"]),
        (&Value::Null, &json!(0), &json!(0))
    );
    accounts.save_daily(run(guest(1), today(), 20));
    assert_eq!(
        accounts.daily_status(&guest(1), today()).await,
        DailyStatus::Unknown
    );
}

#[tokio::test]
async fn the_first_finished_run_counts() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    let d = b.get("/api/daily").await;
    assert_eq!((&d["mine"], &d["players"]), (&Value::Null, &json!(0)));
    assert!(d["resets_at"].as_str().unwrap().ends_with("T18:30:00Z"));
    b.get("/api/me").await;
    let id = b.identity(&site.accounts);
    let status = async |n| site.accounts.daily_status(&id, n).await;
    assert_eq!(status(today()).await, DailyStatus::NotPlayed);
    site.accounts.save_daily(run(id.clone(), today(), 31));
    // At once, and also after it is stored.
    assert_eq!(status(today()).await, DailyStatus::Played { rolls: 31 });
    assert_eq!(b.get("/api/daily").await["mine"], 31);
    assert_eq!(status(today()).await, DailyStatus::Played { rolls: 31 });
    assert_eq!(status(today() + 1).await, DailyStatus::NotPlayed);
    site.accounts.save_daily(run(id.clone(), today(), 12));
    let d = b.get("/api/daily").await;
    assert_eq!(
        (&d["mine"], &d["players"], &d["streak"]),
        (&json!(31), &json!(1), &json!(1))
    );
    assert_eq!(d["better_than"], Value::Null, "too few players");

    // A run of nobody is not stored.
    site.accounts
        .save_daily(run(Identity::default(), today(), 12));
    // Four others: 20, 31, 40, 50 rolls. Asha beats two of four.
    for (n, rolls) in [(1, 20), (2, 31), (3, 40), (4, 50)] {
        site.accounts.save_daily(run(guest(n), today(), rolls));
    }
    site.wait_for("daily_runs", 5).await;
    let d = b.get("/api/daily").await;
    assert_eq!((&d["better_than"], &d["players"]), (&json!(50), &json!(5)));
    // Daily runs are not games.
    assert_eq!(b.get("/api/me/stats").await["total"]["games"], 0);
    assert_eq!(site.count("games").await, 0);
    let mut stranger = site.browser();
    let d = stranger.get("/api/daily").await;
    assert_eq!(
        (&d["better_than"], &d["players"]),
        (&Value::Null, &json!(5))
    );
    site.done().await;
}

#[tokio::test]
async fn guest_runs_move_to_the_account_without_duplicates() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut phone = site.browser();
    phone.sign_in("7", "Asha").await;
    let on_phone = phone.identity(&site.accounts);
    let mut b = site.browser();
    b.get("/api/me").await;
    let id = b.identity(&site.accounts);
    let base = SystemTime::now() - Duration::from_secs(10_000);
    let later = |mut r: DailyRun, seconds| {
        r.ended_at = base + Duration::from_secs(seconds);
        r
    };
    // Board 1: only as guest. 2: the phone was first. 3: the guest was first.
    site.accounts.save_daily(later(run(id.clone(), 1, 11), 1));
    site.accounts
        .save_daily(later(run(on_phone.clone(), 2, 22), 2));
    site.accounts.save_daily(later(run(id.clone(), 2, 21), 3));
    site.accounts.save_daily(later(run(id.clone(), 3, 31), 4));
    site.accounts.save_daily(later(run(on_phone, 3, 32), 5));
    site.wait_for("daily_runs", 5).await;
    b.sign_in("7", "Asha").await;
    assert_eq!(site.stored().await, [(1, 11), (2, 22), (3, 31)]);
    for browser in [&b, &phone] {
        let d = site.board_on(browser, 3).await;
        assert_eq!((&d["mine"], &d["streak"]), (&json!(31), &json!(3)));
        let boards = json!([{"number": 1, "rolls": 11}, {"number": 2, "rolls": 22}, {"number": 3, "rolls": 31}]);
        assert_eq!(d["recent"], boards);
        assert_eq!(site.board_on(browser, 5).await["streak"], 0);
        assert_eq!(site.board_on(browser, 5).await["best_streak"], 3);
        // A board that is not open yet is never shown.
        assert_eq!(site.board_on(browser, 2).await["mine"], 22);
    }
    // Started as a guest, finished after the sign-in: the account's run, and a
    // second one of the same board is ignored.
    assert_eq!(
        site.accounts.daily_status(&id, 3).await,
        DailyStatus::Played { rolls: 31 }
    );
    site.accounts.save_daily(run(id.clone(), 4, 40));
    site.accounts
        .save_daily(run(phone.identity(&site.accounts), 4, 41));
    site.wait_for("daily_runs", 4).await;
    assert_eq!(site.board_on(&phone, 4).await["mine"], 40);
    // After signing out the browser starts without results.
    b.send("POST", "/api/auth/logout", "").await;
    assert_eq!(site.board_on(&b, 4).await["best_streak"], 0);
    site.done().await;
}

#[tokio::test]
async fn deletion_and_age_remove_runs() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    site.accounts.save_daily(run(id.clone(), 1, 30));
    site.accounts.save_daily(run(guest(1), 1, 25));
    site.wait_for("daily_runs", 2).await;
    assert_eq!(
        b.send("DELETE", "/api/me", "").await.0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(site.stored().await, [(1, 25)]);
    // This run ended after the deletion.
    let mut conn = site.db.acquire().await.unwrap();
    daily::save(&mut conn, &run(id, 2, 30)).await.unwrap();
    assert_eq!(site.stored().await, [(1, 25)]);
    site.run("UPDATE guests SET last_seen_at = now() - interval '181 days'")
        .await;
    crate::save::remove_old(&mut conn).await.unwrap();
    drop(conn);
    assert_eq!(site.count("daily_runs").await, 0);
    site.done().await;
}
