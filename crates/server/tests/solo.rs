//! An online room with one human and bots: nobody has to hurry.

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

/// The next update, which must have no time limit.
async fn untimed(c: &mut Client) -> GameView {
    loop {
        if let ServerMsg::Update { view, ms_left, .. } = c.recv().await {
            assert_eq!(ms_left, None);
            return view;
        }
    }
}

async fn silent(c: &mut Client) {
    let next = tokio::time::timeout(ms(150), c.recv()).await;
    assert!(next.is_err(), "unexpected {next:?}");
}

#[tokio::test]
async fn no_timers_and_no_autopilot() {
    let s = start(hurried()).await;
    let mut all = s.lobby(3, 1, &["easy"]).await;
    let c = &mut all[0];
    c.send(json!({"type": "start"})).await;
    // The bots place, and then everything waits for the human.
    let mut view = untimed(c).await;
    while view.seats.iter().filter(|s| s.placed).count() < 2 {
        view = untimed(c).await;
    }
    silent(c).await;
    c.react_to(&view).await;
    loop {
        view = untimed(c).await;
        if view.phase == Phase::Moving && view.turn == 0 {
            break;
        }
        c.react_to(&view).await;
    }
    silent(c).await;
    c.react_to(&view).await;
    while view.phase != Phase::Over {
        view = untimed(c).await;
        c.react_to(&view).await;
    }
    assert!(!c.room.as_ref().unwrap().players[0].autopilot);
    // The rematch has no timers either.
    c.send(json!({"type": "rematch"})).await;
    assert_eq!(untimed(c).await.phase, Phase::Placing);
}

#[tokio::test]
async fn the_game_waits_for_a_lost_player() {
    let cfg = Config {
        bot_place_delay: ms(60),
        bot_roll_delay: ms(60),
        ..hurried()
    };
    let s = start(cfg).await;
    let mut all = s.lobby(2, 1, &["easy"]).await;
    let mut c = all.pop().unwrap();
    c.send(json!({"type": "start"})).await;
    // While the bot is about to place.
    untimed(&mut c).await;
    c.ws.close(None).await.unwrap();
    tokio::time::sleep(ms(150)).await;
    let mut c = resume(&s, &c).await;
    let mut view = untimed(&mut c).await;
    assert!(view.seats.iter().all(|s| !s.placed), "the bot has waited");
    c.react_to(&view).await;

    // While the bot is about to roll.
    while !(view.phase == Phase::Rolling && view.turn == 2) {
        view = untimed(&mut c).await;
        if view.turn == 0 && view.phase != Phase::Placing {
            c.react_to(&view).await;
        }
    }
    c.ws.close(None).await.unwrap();
    tokio::time::sleep(ms(150)).await;
    let mut c = resume(&s, &c).await;
    assert!(!c.room.as_ref().unwrap().players[0].autopilot);
    assert_eq!(untimed(&mut c).await, view, "the bot has waited");
    // It goes on by itself, to the end.
    c.play_out().await;
}

#[tokio::test]
async fn timers_stop_when_the_other_human_leaves() {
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
            } => assert!(events.is_empty() && ms_left.is_none()),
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
    // The bot plays its turn, then the game waits.
    let mut view = untimed(c).await;
    while view.turn != 0 {
        view = untimed(c).await;
    }
    silent(c).await;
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
    untimed(&mut all[0]).await;
    drop(all);
    s.wait_rooms(0).await;
    let records = records.lock().unwrap();
    assert_eq!(records.len(), 1);
    assert!(!records[0].finished && records[0].players[0].left_early);
    assert_eq!(records[0].players[0].autopilot_turns, 0);
}
