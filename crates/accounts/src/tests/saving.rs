use axum::http::StatusCode;
use engine::{Event, TrapKind};
use serde_json::{Value, json};

use super::site::{Site, bot, events, game, human};
use crate::{
    GameMode, Identity,
    save::{Queued, save_game},
};

#[tokio::test]
async fn a_game_is_stored_with_all_details() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    let mut g = game(
        vec![human(0, "Asha", b.identity(&site.accounts)), bot(2, "hard")],
        &[2, 0],
    );
    g.game_no = 3;
    g.players[0].autopilot_turns = 4;
    g.events = events(&[
        Event::Rolled {
            seat: 0,
            dice: [6, 5],
        },
        Event::Moved {
            seat: 0,
            token: 0,
            die: 1,
            from: 0,
            to: 5,
        },
        Event::Trapped {
            seat: 0,
            token: 0,
            cell: 5,
            owner: 2,
            kind: TrapKind::Home,
        },
        Event::Won {
            seat: 2,
            seats: vec![2],
        },
    ]);
    site.play(g).await;
    let row: Value = sqlx::query_scalar("SELECT to_jsonb(g) FROM games g")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert_eq!(row["mode"], "online");
    assert_eq!((&row["game_no"], &row["seconds"]), (&json!(3), &json!(100)));
    assert_eq!(
        (&row["winner_seat"], &row["player_count"]),
        (&json!(2), &json!(2))
    );
    assert_eq!(
        row["markers"][0],
        json!({"seat": 0, "cells": [5, 7, 9], "real": 1, "kind": "home"})
    );
    assert_eq!(
        row["events"][0],
        json!([0, {"type": "rolled", "seat": 0, "dice": [6, 5]}])
    );
    let rows: Value = sqlx::query_scalar("SELECT jsonb_agg(p ORDER BY seat) FROM game_players p")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert_eq!(rows[0]["name"], "Asha");
    assert_eq!(
        (&rows[0]["place"], &rows[1]["place"]),
        (&json!(2), &json!(1))
    );
    assert_eq!(
        (&rows[0]["rolls"], &rows[0]["sixes"]),
        (&json!(1), &json!(1))
    );
    assert_eq!(
        (&rows[0]["times_trapped"], &rows[1]["traps_landed"]),
        (&json!(1), &json!(1))
    );
    assert_eq!(
        (&rows[0]["final_progress"], &rows[0]["autopilot_turns"]),
        (&json!(-2), &json!(4))
    );
    assert_eq!(rows[1]["bot"], "hard");
    site.done().await;
}

#[tokio::test]
async fn saving_the_same_item_twice_changes_nothing() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let players = vec![human(0, "Asha", b.identity(&site.accounts)), bot(2, "easy")];
    let item = Queued {
        key: [9; 16],
        game: game(players, &[0, 2]),
    };
    let mut conn = site.db.acquire().await.unwrap();
    save_game(&mut conn, &item).await.unwrap();
    save_game(&mut conn, &item).await.unwrap();
    drop(conn);
    assert_eq!(
        (site.count("games").await, site.count("game_players").await),
        (1, 2)
    );
    assert_eq!(
        b.get("/api/me/stats").await["total"],
        json!({"games": 1, "wins": 1})
    );
    site.done().await;
}

#[tokio::test]
async fn a_game_that_cannot_be_saved_does_not_block_the_next() {
    let Some(site) = Site::start().await else {
        return;
    };
    let good = || {
        game(
            vec![human(0, "A", Identity::default()), bot(2, "easy")],
            &[0, 2],
        )
    };
    let mut bad = good();
    bad.players[1].seat = 0;
    site.accounts.record(bad);
    site.play(good()).await;
    assert_eq!(
        (site.count("games").await, site.count("game_players").await),
        (1, 2)
    );
    site.done().await;
}

#[tokio::test]
async fn guest_games_move_to_the_account() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    let guest = b.identity(&site.accounts);
    let won = |id: &Identity| game(vec![human(0, "Asha", id.clone()), bot(2, "easy")], &[0, 2]);
    site.play(won(&guest)).await;
    let total = |stats: Value| stats["total"]["games"].as_i64().unwrap();
    assert_eq!(
        total(b.get("/api/me/stats").await),
        1,
        "a guest has stats too"
    );
    assert_eq!(
        b.get("/api/me/games").await["games"][0]["players"][0]["you"],
        true
    );

    b.sign_in("7", "Asha").await;
    assert_eq!(total(b.get("/api/me/stats").await), 1);
    // This game started before the sign-in and ended after it.
    site.play(won(&guest)).await;
    assert_eq!(total(b.get("/api/me/stats").await), 2);
    site.play(won(&b.identity(&site.accounts))).await;
    assert_eq!(total(b.get("/api/me/stats").await), 3);

    // The same person on another device.
    let mut phone = site.browser();
    phone.sign_in("7", "Asha").await;
    assert_eq!(total(phone.get("/api/me/stats").await), 3);

    // The next person on this browser starts with nothing and takes nothing.
    b.send("POST", "/api/auth/logout", "").await;
    assert_eq!(total(b.get("/api/me/stats").await), 0);
    b.sign_in("8", "Ben").await;
    assert_eq!(total(b.get("/api/me/stats").await), 0);
    assert_eq!(total(phone.get("/api/me/stats").await), 3);
    site.done().await;
}

/// Ben signs in where Asha is still signed in.
#[tokio::test]
async fn a_browser_never_moves_to_a_second_account() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    b.sign_in("7", "Asha").await;
    let asha = b.identity(&site.accounts);
    b.sign_in("8", "Ben").await;
    let ben = b.identity(&site.accounts);
    assert_ne!(asha.guest_hash, ben.guest_hash);
    // Asha's session ended, but the browser id still says whose game it was.
    site.play(game(vec![human(0, "Asha", asha), bot(2, "easy")], &[0, 2]))
        .await;
    assert_eq!(b.get("/api/me/stats").await["total"]["games"], 0);
    let owner = "SELECT count(*) FROM game_players p JOIN users u ON u.id = p.user_id
                 WHERE u.google_sub = '7'";
    assert_eq!(site.number(owner).await, 1);
    site.done().await;
}

#[tokio::test]
async fn local_games_count_for_nobody() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    let mut g = game(
        vec![human(0, "Asha", id.clone()), human(2, "Mum", id)],
        &[0, 2],
    );
    g.mode = GameMode::Local;
    site.play(g).await;
    assert_eq!(b.get("/api/me/stats").await["total"]["games"], 0);
    assert_eq!(
        b.get("/api/me/games").await,
        json!({"games": [], "next": null})
    );
    let dump = site.dump().await;
    assert!(
        !dump.contains("Mum"),
        "nobody could ever ask to delete this name"
    );
    site.done().await;
}

#[tokio::test]
async fn history_pages() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    let id = b.identity(&site.accounts);
    for no in 1..=23 {
        let mut g = game(
            vec![
                human(0, "Asha", id.clone()),
                human(2, "Ben", Identity::default()),
            ],
            if no % 2 == 0 { &[0, 2] } else { &[2, 0] },
        );
        g.game_no = no;
        site.accounts.record(g);
    }
    site.wait_for("games", 23).await;

    let first = b.get("/api/me/games?limit=10").await;
    assert_eq!(first["games"].as_array().unwrap().len(), 10);
    let newest = &first["games"][0];
    assert_eq!(
        (&newest["won"], &newest["finished"]),
        (&json!(false), &json!(true))
    );
    assert_eq!(newest["seconds"], 100);
    assert_eq!(
        newest["players"],
        json!([
            {"seat": 0, "name": "Asha", "bot": null, "place": 2, "you": true},
            {"seat": 2, "name": "Ben", "bot": null, "place": 1, "you": false},
        ])
    );
    let mut ids: Vec<String> = Vec::new();
    let mut page = first;
    let mut sizes = vec![];
    loop {
        let games = page["games"].as_array().unwrap();
        sizes.push(games.len());
        ids.extend(games.iter().map(|g| g["id"].as_str().unwrap().to_owned()));
        let Some(next) = page["next"].as_str() else {
            break;
        };
        page = b
            .get(&format!("/api/me/games?before={next}&limit=10"))
            .await;
    }
    assert_eq!(sizes, [10, 10, 3]);
    let numbers: Vec<i64> = ids.iter().map(|id| id.parse().unwrap()).collect();
    assert!(numbers.is_sorted_by(|a, b| a > b));

    // An exact last page has no next one.
    let exact = b.get("/api/me/games?limit=23").await;
    assert_eq!(
        (exact["games"].as_array().unwrap().len(), &exact["next"]),
        (23, &Value::Null)
    );
    assert_eq!(
        b.get("/api/me/games").await["games"]
            .as_array()
            .unwrap()
            .len(),
        20
    );
    let got = b.send("GET", "/api/me/games?before=x", "").await;
    assert_eq!(got.0, StatusCode::BAD_REQUEST);
    // Someone else sees none of these.
    let mut other = site.browser();
    other.get("/api/me").await;
    assert_eq!(other.get("/api/me/games").await["games"], json!([]));
    site.done().await;
}
