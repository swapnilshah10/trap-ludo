//! Turn limits, and who plays for a human who is late or offline. With one
//! human and bots the game waits while they are offline.

mod common;

use std::sync::{Arc, Mutex};

use common::*;
use engine::{GameView, Phase};
use serde_json::json;
use server::{
    Config, Services,
    proto::{PlayerKind, ServerMsg},
};

/// Every timer that could act for a human is very short.
fn hurried() -> Config {
    Config {
        turn: ms(20),
        place: ms(20),
        offline_bot: ms(20),
        disconnect_grace: ms(20),
        ..fast()
    }
}

async fn resume(s: &Server, old: &Client) -> Client {
    let mut c = s.client().await;
    c.send(json!({"type": "resume", "code": old.code(), "key": old.key}))
        .await;
    c.joined().await;
    c
}

async fn update(c: &mut Client) -> (GameView, Option<u64>) {
    loop {
        if let ServerMsg::Update { view, ms_left, .. } = c.recv().await {
            return (view, ms_left);
        }
    }
}

async fn silent(c: &mut Client) {
    let next = tokio::time::timeout(ms(150), c.recv()).await;
    assert!(next.is_err(), "unexpected {next:?}");
}

#[tokio::test]
async fn late_turns_are_played_but_there_is_no_autopilot() {
    let s = start(hurried()).await;
    let mut all = s.lobby(3, 1, &["easy"]).await;
    let c = &mut all[0];
    c.send(json!({"type": "start"})).await;
    // The bots place, and then everything waits for the human.
    let mut view = update(c).await.0;
    while view.seats.iter().filter(|s| s.placed).count() < 2 {
        let (next, left) = update(c).await;
        assert_eq!(left, None);
        view = next;
    }
    silent(c).await;
    c.react_to(&view).await;
    // From here on the human does nothing.
    let mut limits = 0;
    while view.phase != Phase::Over {
        let (next, left) = update(c).await;
        limits += u32::from(left.is_some());
        view = next;
    }
    assert!(limits > 2);
    assert!(!c.room.as_ref().unwrap().players[0].autopilot);
    // The rematch has no limit for the trap either.
    c.send(json!({"type": "rematch"})).await;
    let (view, left) = update(c).await;
    assert_eq!((view.phase, left), (Phase::Placing, None));
}

/// A roll and its move share one limit.
#[tokio::test]
async fn a_move_has_what_its_roll_left() {
    let s = start(fast()).await;
    let mut all = s.lobby(2, 1, &["easy"]).await;
    let c = &mut all[0];
    c.send(json!({"type": "start"})).await;
    let mut view = update(c).await.0;
    c.react_to(&view).await;
    loop {
        let (next, left) = update(c).await;
        view = next;
        match (view.phase, view.turn) {
            (Phase::Rolling, 0) => {
                assert!((29_000..=30_000).contains(&left.unwrap()));
                tokio::time::sleep(ms(300)).await;
                c.react_to(&view).await;
            }
            (Phase::Moving, 0) => {
                assert!(left.unwrap() <= 29_700, "{left:?}");
                return;
            }
            _ => assert_eq!(left, None),
        }
    }
}

#[tokio::test]
async fn a_bot_plays_for_an_offline_human_until_they_are_back() {
    let s = start(Config {
        offline_bot: ms(40),
        bot_roll_delay: ms(20),
        bot_move_delay: ms(20),
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        let view = c.view_where(|v| v.phase == Phase::Placing).await;
        c.react_to(&view).await;
    }
    let mut lost = all.pop().unwrap();
    let view = lost.view_where(|v| v.phase == Phase::Rolling).await;
    assert_eq!(view.turn, 0);
    lost.ws.close(None).await.unwrap();
    let c = &mut all[0];
    let mut view = c.view_where(|v| v.phase == Phase::Rolling).await;
    c.room_where(|r| r.players[1].autopilot).await;
    // The turns of the lost player pass without a wait.
    while view.rolls_total < 6 {
        c.react_to(&view).await;
        view = c.view_where(|v| v.turn == 0).await;
    }
    let back = resume(&s, &lost).await;
    let room = back.room.as_ref().unwrap();
    assert!(room.players[1].connected && !room.players[1].autopilot);
}

/// Somebody who is away while the traps are hidden keeps their choice.
#[tokio::test]
async fn no_bot_hides_the_trap_of_an_offline_human_at_once() {
    let s = start(Config {
        offline_bot: ms(20),
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    drop(all.pop());
    let c = &mut all[0];
    c.room_where(|r| !r.players[1].connected).await;
    tokio::time::sleep(ms(150)).await;
    assert!(!c.room.as_ref().unwrap().players[1].autopilot);
}

#[tokio::test]
async fn a_shared_screen_has_turn_limits() {
    let s = start(hurried()).await;
    let mut c = s.client().await;
    c.send(json!({"type": "create", "mode": "local", "players": 2, "name": "A", "names": ["A", "B"], "bots": []}))
        .await;
    c.joined().await;
    let mut view = update(&mut c).await.0;
    for seat in [0, 2] {
        let cell = view.layout.placeable[0];
        c.send(json!({"type": "place", "seat": seat, "cell": cell}))
            .await;
        view = update(&mut c).await.0;
    }
    assert_eq!(view.phase, Phase::Rolling);
    c.view_where(|v| v.phase == Phase::Over).await;
}

#[tokio::test]
async fn the_game_waits_for_a_lost_player() {
    let cfg = Config {
        turn: ms(60_000),
        bot_place_delay: ms(60),
        bot_roll_delay: ms(60),
        ..hurried()
    };
    let s = start(cfg).await;
    let mut all = s.lobby(2, 1, &["easy"]).await;
    let mut c = all.pop().unwrap();
    c.send(json!({"type": "start"})).await;
    // While the bot is about to place.
    update(&mut c).await;
    c.ws.close(None).await.unwrap();
    tokio::time::sleep(ms(150)).await;
    let mut c = resume(&s, &c).await;
    let mut view = update(&mut c).await.0;
    assert!(view.seats.iter().all(|s| !s.placed), "the bot has waited");
    c.react_to(&view).await;

    // While the bot is about to roll.
    while !(view.phase == Phase::Rolling && view.turn == 2) {
        view = update(&mut c).await.0;
        if view.turn == 0 && view.phase != Phase::Placing {
            c.react_to(&view).await;
        }
    }
    c.ws.close(None).await.unwrap();
    tokio::time::sleep(ms(150)).await;
    let mut c = resume(&s, &c).await;
    assert!(!c.room.as_ref().unwrap().players[0].autopilot);
    assert_eq!(update(&mut c).await.0, view, "the bot has waited");
    // It goes on by itself, to the end.
    c.play_out().await;
}

#[tokio::test]
async fn only_turns_have_a_limit_when_the_other_human_leaves() {
    let s = start(fast()).await;
    for placing in [true, false] {
        let mut all = s.lobby(2, 2, &[]).await;
        all[0].send(json!({"type": "start"})).await;
        if !placing {
            for c in &mut all {
                let view = c.view_where(|v| v.phase == Phase::Placing).await;
                c.react_to(&view).await;
            }
            all[1].view_where(|v| v.phase == Phase::Rolling).await;
        }
        all[1].send(json!({"type": "leave"})).await;
        let c = &mut all[0];
        c.room_where(|r| r.players[1].kind == PlayerKind::Bot).await;
        match c.recv().await {
            ServerMsg::Update {
                events, ms_left, ..
            } => assert!(events.is_empty() && ms_left.is_none() == placing),
            other => panic!("expected an update, got {other:?}"),
        }
    }
}

#[tokio::test]
async fn timers_stay_while_the_other_human_is_only_disconnected() {
    let cfg = Config {
        bot_roll_delay: ms(20),
        bot_move_delay: ms(20),
        ..hurried()
    };
    let s = start(cfg).await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    drop(all.pop());
    let c = &mut all[0];
    // The server plays for both, because the other one may come back.
    c.room_where(|r| r.players.iter().all(|p| p.autopilot))
        .await;
    c.view_where(|v| v.phase == Phase::Over).await;
}

#[tokio::test]
async fn the_last_human_gets_the_seat_back_from_autopilot() {
    let cfg = Config {
        bot_roll_delay: ms(40),
        bot_move_delay: ms(40),
        ..hurried()
    };
    let s = start(cfg).await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    all[0]
        .room_where(|r| r.players.iter().all(|p| p.autopilot))
        .await;
    all[1].send(json!({"type": "leave"})).await;
    let c = &mut all[0];
    let room = c.room_where(|r| r.players[1].kind == PlayerKind::Bot).await;
    assert!(!room.players[0].autopilot);
    c.view_where(|v| v.phase == Phase::Over).await;
    assert!(!c.room.as_ref().unwrap().players[0].autopilot);
}

#[tokio::test]
async fn a_waiting_room_is_closed_and_recorded_as_not_finished() {
    let records = Arc::new(Mutex::new(Vec::new()));
    let kept = records.clone();
    let services = Services {
        record: Arc::new(move |game| kept.lock().unwrap().push(game)),
        ..Services::none()
    };
    let cfg = Config {
        idle_room: ms(150),
        ..hurried()
    };
    let s = start_with(cfg, services).await;
    let mut all = s.lobby(2, 1, &["hard"]).await;
    all[0].send(json!({"type": "start"})).await;
    update(&mut all[0]).await;
    drop(all);
    s.wait_rooms(0).await;
    let records = records.lock().unwrap();
    assert_eq!(records.len(), 1);
    assert!(!records[0].finished && records[0].players[0].left_early);
    assert_eq!(records[0].players[0].autopilot_turns, 0);
}

#[tokio::test]
async fn a_held_solo_game_waits() {
    let s = start(Config {
        bot_roll_delay: ms(20),
        bot_move_delay: ms(20),
        ..hurried()
    })
    .await;
    let mut all = s.lobby(2, 1, &["easy"]).await;
    let c = &mut all[0];
    c.send(json!({"type": "start"})).await;
    let view = update(c).await.0;
    c.react_to(&view).await;
    c.send(json!({"type": "hold", "on": true})).await;
    // What was on its way arrives, and then nothing moves.
    while tokio::time::timeout(ms(150), c.recv()).await.is_ok() {}
    silent(c).await;
    c.send(json!({"type": "hold", "on": false})).await;
    assert!(update(c).await.1.is_some());
}
