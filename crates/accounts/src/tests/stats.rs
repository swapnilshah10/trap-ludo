use std::time::Duration;

use engine::{Event, SlideKind, TrapKind};
use serde_json::json;

use super::site::{Site, bot, events, game, human};
use crate::{GameRecord, Identity};

#[tokio::test]
async fn nobody_has_no_games() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    let empty = b.get("/api/me/stats").await;
    b.get("/api/me").await;
    assert_eq!(b.get("/api/me/stats").await, empty);
    b.sign_in("7", "Asha").await;
    assert_eq!(b.get("/api/me/stats").await, empty);
    let level = json!({"games": 0, "wins": 0});
    assert_eq!(
        empty,
        json!({
            "total": level, "vs_people": level,
            "vs_bots": {"easy": level, "medium": level, "hard": level},
            "current_streak": 0, "best_streak": 0, "traps_landed": 0, "bluffs_called": 0,
            "times_trapped": 0, "captures": 0, "times_captured": 0, "snakes": 0, "ladders": 0, "fakes_believed": 0,
            "play_seconds": 0, "fastest_win_seconds": null,
        })
    );
    site.done().await;
}

#[tokio::test]
async fn stats_add_up() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.sign_in("7", "Asha").await;
    let id = b.identity(&site.accounts);
    let me = || human(0, "Asha", id.clone());
    let ben = |seat| {
        human(
            seat,
            "Ben",
            Identity {
                guest_hash: Some([5; 32]),
                session_hash: None,
            },
        )
    };

    let mut games: Vec<GameRecord> = vec![
        // Three wins in a row, against easy bots, one easy bot, and Ben.
        game(vec![me(), bot(1, "easy"), bot(2, "easy")], &[0, 1, 2]),
        game(vec![me(), bot(2, "easy")], &[0, 2]),
        game(vec![me(), ben(2)], &[0, 2]),
        // A loss against hard.
        game(vec![me(), bot(2, "hard")], &[2, 0]),
        // A win against mixed bots: in the total only.
        game(vec![me(), bot(1, "easy"), bot(2, "hard")], &[0, 2, 1]),
        // Nobody finished it: no game, no loss, and the run goes on.
        game(vec![me(), ben(2)], &[0, 2]),
        // A win with Ben and a bot: against people.
        game(vec![me(), ben(1), bot(2, "medium")], &[0, 1, 2]),
    ];
    games[5].finished = false;
    games[5].ranking = vec![];
    games[5].winners = vec![];
    // The fastest win, with some counted events.
    games[1].started_at = games[1].ended_at - Duration::from_secs(40);
    games[1].events = events(&[
        Event::Trapped {
            seat: 2,
            token: 0,
            cell: 5,
            owner: 0,
            kind: TrapKind::Home,
        },
        Event::Captured {
            by: 0,
            seat: 2,
            token: 1,
            cell: 5,
        },
        Event::Captured {
            by: 0,
            seat: 2,
            token: 0,
            cell: 5,
        },
        Event::Captured {
            by: 2,
            seat: 0,
            token: 0,
            cell: 5,
        },
        Event::Slid {
            seat: 0,
            token: 0,
            kind: SlideKind::Ladder,
            from: 2,
            to: 9,
        },
        Event::Slid {
            seat: 0,
            token: 0,
            kind: SlideKind::Snake,
            from: 12,
            to: 5,
        },
        Event::Slid {
            seat: 2,
            token: 0,
            kind: SlideKind::Snake,
            from: 12,
            to: 5,
        },
        Event::Bluffed {
            seat: 0,
            token: 0,
            cell: 5,
            owner: 2,
        },
        Event::MarkersRemoved { ids: vec![6] },
        Event::Trapped {
            seat: 0,
            token: 0,
            cell: 7,
            owner: 2,
            kind: TrapKind::Home,
        },
    ]);
    let count = games.len() as i64;
    let end = games[0].ended_at;
    let start = end - Duration::from_secs(10_000);
    for (i, mut g) in (0..).zip(games) {
        let length = g.ended_at.duration_since(g.started_at).unwrap();
        g.started_at = start + Duration::from_secs(i * 200);
        g.ended_at = g.started_at + length;
        site.accounts.record(g);
    }
    site.wait_for("games", count).await;

    let stats = b.get("/api/me/stats").await;
    let tally = |games, wins| json!({"games": games, "wins": wins});
    assert_eq!(
        stats,
        json!({
            "total": tally(6, 5), "vs_people": tally(2, 2),
            "vs_bots": {"easy": tally(2, 2), "medium": tally(0, 0), "hard": tally(1, 0)},
            "current_streak": 2, "best_streak": 3,
            "traps_landed": 1, "bluffs_called": 1, "times_trapped": 1,
            "captures": 2, "times_captured": 1, "snakes": 1, "ladders": 1, "fakes_believed": 0,
            "play_seconds": 540, "fastest_win_seconds": 40,
        })
    );

    // Leaving early while others finish is a game without a win, even if the
    // bot that took over won it.
    let mut left = game(vec![me(), ben(2)], &[0, 2]);
    left.players[0].left_early = true;
    site.play(left).await;
    let stats = b.get("/api/me/stats").await;
    assert_eq!(stats["total"], tally(7, 5));
    assert_eq!(
        (&stats["current_streak"], &stats["best_streak"]),
        (&json!(0), &json!(3))
    );
    let history = b.get("/api/me/games").await;
    assert_eq!(history["games"][0]["won"], false);
    assert_eq!(history["games"][2]["finished"], false);
    assert_eq!(history["games"][2]["players"][0]["place"], json!(null));

    // Playing against oneself is one game and not a game against people.
    site.play(game(vec![me(), human(2, "Asha 2", id.clone())], &[0, 2]))
        .await;
    let stats = b.get("/api/me/stats").await;
    assert_eq!(
        (&stats["total"], &stats["vs_people"]),
        (&tally(8, 6), &tally(3, 2))
    );
    site.done().await;
}
