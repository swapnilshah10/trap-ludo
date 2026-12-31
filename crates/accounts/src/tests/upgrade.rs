//! From a filled version 1 database to the current one, and back.

use engine::{Event, Options, TrapKind};
use serde_json::{Value, json};

use super::{
    play::play,
    site::{Site, bot, events, game, human},
};
use crate::db::MIGRATIONS;

/// Rows as version 1 wrote them. Asha (user 1) played 4 games.
const ROWS: &str = r#"
CREATE TABLE schema_version (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_version (version) VALUES (1);
INSERT INTO users (google_sub, email, name) VALUES
    ('7', '7@mail.example', 'Asha'), ('8', '8@mail.example', 'Ben');
INSERT INTO guests (id_hash, user_id) VALUES
    (decode(repeat('01', 32), 'hex'), 1), (decode(repeat('02', 32), 'hex'), NULL);
INSERT INTO games (save_key, mode, game_no, started_at, ended_at, seconds, finished,
                   winner_seat, player_count, markers, events)
SELECT decode(lpad(n::text, 32, '0'), 'hex'), 'online', n, now() - interval '1 day', now() - interval '1 day' + n * interval '1 hour',
       100, n < 4, CASE WHEN n < 4 THEN 0 END, 2, '[{"seat": 0, "cells": [3, 4, 5], "real": 1}]',
       '[[5, {"type": "trapped", "seat": 2, "token": 0, "cell": 3, "owner": 0}],
         [6, {"type": "trapped", "seat": 0, "token": 0, "cell": 30, "owner": 2}],
         [7, {"type": "trapped", "seat": 2, "token": 0, "cell": 3, "owner": 0}],
         [9, {"type": "won", "seat": 0}]]'
FROM generate_series(1, 4) n;
"#;

/// The statement of version 1, with its columns only.
const PLAYER: &str = "
INSERT INTO game_players (game_id, seat, name, bot, user_id, guest_id, place,
     final_progress, rolls, sixes, traps_landed, times_trapped, fakes, captures,
     times_captured, snakes, ladders, bonus_rolls, autopilot_turns, left_early) VALUES";

fn version_1() -> String {
    format!(
        "{}{ROWS}{PLAYER}
         (1, 0, 'Asha', NULL, 1, NULL, 1, 112, 9, 1, 2, 1, 3, 1, 1, 1, 1, 1, 0, false),
         (1, 2, 'Ben', NULL, 2, NULL, 2, 40, 9, 1, 1, 2, 3, 1, 1, 1, 1, 1, 0, false),
         (2, 0, 'Asha', NULL, 1, NULL, 2, 80, 9, 1, 2, 1, 0, 0, 0, 0, 0, 1, 0, false),
         (2, 2, 'Gil', NULL, NULL, 2, 1, 112, 9, 1, 1, 2, 0, 0, 0, 0, 0, 1, 0, false),
         (3, 0, 'Asha', NULL, 1, NULL, 1, 112, 9, 1, 2, 1, 0, 0, 0, 0, 0, 1, 0, true),
         (3, 2, 'Bot', 'easy', NULL, NULL, 2, 40, 9, 1, 1, 2, 0, 0, 0, 0, 0, 1, 0, false),
         (4, 0, 'Asha', NULL, 1, NULL, NULL, 40, 9, 1, 2, 1, 0, 0, 0, 0, 0, 1, 0, false),
         (4, 2, 'Ben', NULL, 2, NULL, NULL, 40, 9, 1, 1, 2, 0, 0, 0, 0, 0, 1, 0, false);",
        MIGRATIONS[0]
    )
}

#[tokio::test]
async fn old_games_keep_their_numbers() {
    let Some(site) = Site::start_on(&version_1()).await else {
        return;
    };
    site.wait_for("schema_version", 2).await;
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let tally = |games: i32, wins: i32| json!({"games": games, "wins": wins});
    let old = b.get("/api/me/stats").await;
    assert_eq!(
        old,
        json!({
            "total": tally(3, 1), "vs_people": tally(2, 1),
            "vs_bots": {"easy": tally(1, 0), "medium": tally(0, 0), "hard": tally(0, 0)},
            "current_streak": 0, "best_streak": 1, "traps_landed": 6, "bluffs_called": 3,
            "times_trapped": 3, "captures": 1, "times_captured": 1, "snakes": 1, "ladders": 1,
            "fakes_believed": 0, "play_seconds": 300, "fastest_win_seconds": 100,
        })
    );
    let history = b.get("/api/me/games").await;
    let won: Vec<_> = history["games"]
        .as_array()
        .unwrap()
        .iter()
        .map(|g| &g["won"])
        .collect();
    assert_eq!(won, [false, false, false, true]);
    // The traps come from the stored events.
    let rival = |name: &str, n: [i32; 5]| {
        json!({"name": name, "games": n[0], "wins": n[1], "losses": n[2],
               "trapped_them": n[3], "trapped_me": n[4]})
    };
    let rivals = b.get("/api/me/rivals").await;
    assert_eq!(
        rivals,
        json!([rival("Gil", [1, 0, 1, 2, 1]), rival("Ben", [1, 1, 0, 2, 1])])
    );

    // New games add to the old ones.
    let mut ben = site.browser();
    ben.sign_in("8", "Ben").await;
    let me = human(0, "Asha", b.identity(&site.accounts));
    let mut g = game(
        vec![me, human(2, "Ben", ben.identity(&site.accounts))],
        &[0, 2],
    );
    g.events = events(&[Event::Trapped {
        seat: 0,
        token: 0,
        cell: 5,
        owner: 2,
        kind: TrapKind::Home,
    }]);
    site.play(g).await;
    assert_eq!(b.get("/api/me/stats").await["total"], tally(4, 2));
    assert_eq!(
        b.get("/api/me/rivals").await[0],
        rival("Ben", [2, 2, 0, 2, 2])
    );

    // Version 1 runs again for a while and writes a game its own way.
    site.run(
        "INSERT INTO games (save_key, mode, game_no, started_at, ended_at, seconds, finished,
                            winner_seat, player_count, markers, events)
         VALUES ('x', 'online', 1, now(), now() + interval '1 hour', 60, true, 0, 2, '[]', '[]')",
    )
    .await;
    let id = site.number("SELECT max(id) FROM games").await;
    site.run(&format!(
        "{PLAYER} ({id}, 0, 'Asha', NULL, 1, NULL, 1, 112, 9, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, false),
                  ({id}, 2, 'Bot', 'hard', NULL, NULL, 2, 1, 9, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, false)"
    ))
    .await;
    let stats = b.get("/api/me/stats").await;
    assert_eq!(
        (&stats["total"], &stats["vs_bots"]["hard"]),
        (&tally(5, 3), &tally(1, 1))
    );
    site.done().await;
}

#[tokio::test]
async fn team_games_count_for_both_partners() {
    let Some(site) = Site::start().await else {
        return;
    };
    let (mut b, mut ben) = (site.browser(), site.browser());
    b.sign_in("7", "Asha").await;
    ben.sign_in("8", "Ben").await;
    let options = Options {
        teams: true,
        ..Options::default()
    };
    let asha = || human(0, "Asha", b.identity(&site.accounts));
    let partner = || human(2, "Ben", ben.identity(&site.accounts));
    let mut won = game(
        vec![asha(), bot(1, "hard"), partner(), bot(3, "hard")],
        &[2, 0, 1, 3],
    );
    won.options = options;
    won.winners = vec![2, 0];
    site.play(won.clone()).await;
    won.winners = vec![1, 3];
    won.ranking = vec![1, 3, 0, 2];
    site.play(won).await;
    // The level of a partner bot says nothing about the opponents.
    let mut solo = game(
        vec![asha(), bot(1, "hard"), bot(2, "easy"), bot(3, "hard")],
        &[2, 0, 1, 3],
    );
    solo.options = options;
    solo.winners = vec![2, 0];
    site.play(solo).await;

    let tally = |games: i32, wins: i32| json!({"games": games, "wins": wins});
    let stats = b.get("/api/me/stats").await;
    assert_eq!(
        (&stats["total"], &stats["vs_people"]),
        (&tally(3, 2), &tally(2, 1))
    );
    assert_eq!(
        (&stats["vs_bots"]["hard"], &stats["vs_bots"]["easy"]),
        (&tally(1, 1), &tally(0, 0))
    );
    assert_eq!(ben.get("/api/me/stats").await["total"], tally(2, 1));
    let history = b.get("/api/me/games").await;
    let first = &history["games"][2];
    assert_eq!(
        (&first["won"], &first["players"][0]["place"]),
        (&json!(true), &json!(2))
    );
    assert_eq!(history["games"][1]["won"], false);
    assert_eq!(b.get("/api/me/rivals").await, json!([]));
    site.done().await;
}

/// Every option is stored, with the numbers of the real events.
#[tokio::test]
async fn games_with_options_are_stored() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let options: Options =
        serde_json::from_value(json!({"length": "blitz", "teams": true, "traps": "mixed"}))
            .unwrap();
    let mut record = play(3, options).record;
    record.players[1] = human(1, "Asha", b.identity(&site.accounts));
    let believed = crate::fakes::fakes_believed(&record)[1];
    let won = record.winners.contains(&1);
    site.play(record.clone()).await;
    let row: Value = sqlx::query_scalar("SELECT to_jsonb(g) FROM games g")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert_eq!(
        (&row["length"], &row["teams"], &row["traps"]),
        (&json!("blitz"), &json!(true), &json!("mixed"))
    );
    assert_eq!(row["markers"][0]["kind"], json!(record.markers[0].3));
    let stats = b.get("/api/me/stats").await;
    assert_eq!(stats["fakes_believed"], believed);
    assert_eq!(stats["total"]["wins"], i32::from(won));
    site.done().await;
}
