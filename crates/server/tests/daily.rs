//! The daily board over real sockets.

mod common;

use std::{
    sync::{Arc, Mutex},
    time::SystemTime,
};

use accounts::{DailyRun, DailyStatus, Identity, daily_number};
use common::*;
use engine::{GameView, Phase};
use serde_json::json;
use server::{
    Config, Seed, Services,
    proto::{ErrorCode, RoomMode, ServerMsg},
};

type Runs = Arc<Mutex<Vec<DailyRun>>>;

fn cfg() -> Config {
    Config {
        daily_seed: Some(Seed(b"a secret only for these tests...".to_vec())),
        daily_idle: ms(30),
        ..fast()
    }
}

/// The cookie `7` is the guest hash `[7; 32]`. The database answers `status`.
fn double(status: DailyStatus) -> (Services, Runs) {
    let runs = Runs::default();
    let kept = runs.clone();
    let services = Services {
        identify: Arc::new(|headers| Identity {
            session_hash: None,
            guest_hash: headers
                .get("cookie")
                .and_then(|c| Some([c.to_str().ok()?.parse().ok()?; 32])),
        }),
        daily_status: Arc::new(move |_, _| Box::pin(async move { status })),
        save_daily: Arc::new(move |run| kept.lock().unwrap().push(run)),
        ..Services::none()
    };
    (services, runs)
}

async fn ask(c: &mut Client) {
    c.send(json!({"type": "daily", "name": " Asha "})).await;
}

async fn enter(s: &Server, cookie: &str) -> (Client, GameView) {
    let mut c = s.client_as(cookie).await;
    ask(&mut c).await;
    c.joined().await;
    let view = state(&mut c).await;
    (c, view)
}

/// The update after `joined`.
async fn state(c: &mut Client) -> GameView {
    match c.recv().await {
        ServerMsg::Update {
            events,
            view,
            ms_left,
            clock_ms,
            ..
        } => {
            assert!(events.is_empty());
            assert_eq!((ms_left, clock_ms), (None, None));
            view
        }
        other => panic!("expected an update, got {other:?}"),
    }
}

async fn refused(c: &mut Client) -> ErrorCode {
    ask(c).await;
    c.error().await
}

/// Plays until `rolls` rolls are made, always the first legal move.
async fn play_to(c: &mut Client, mut view: GameView, rolls: u32) -> GameView {
    while view.phase != Phase::Over && view.rolls_total < rolls {
        if view.phase == Phase::Rolling {
            c.send(json!({"type": "roll"})).await;
        } else {
            let mv = view.legal[0];
            c.send(json!({"type": "move", "token": mv.token, "die": mv.die}))
                .await;
        }
        view = c.view_where(|_| true).await;
    }
    view
}

#[tokio::test]
async fn one_run_per_person_the_same_for_all() {
    let (services, runs) = double(DailyStatus::NotPlayed);
    let s = start_with(cfg(), services).await;
    let (mut a, view) = enter(&s, "1").await;
    let room = a.room.clone().unwrap();
    let number = daily_number(SystemTime::now());
    assert_eq!(
        (room.mode, room.daily, a.you),
        (RoomMode::Daily, Some(number), Some(0))
    );
    assert_eq!(
        (room.players.len(), room.players[0].name.as_str()),
        (1, "Asha")
    );
    // `check_secrets` makes sure that no flag is ever marked as real or fake.
    assert_eq!((view.markers.len(), view.seats.len()), (6, 1));

    // Two people who do the same get exactly the same game.
    let (mut b, other) = enter(&s, "2").await;
    assert_eq!(view, other);
    let end = play_to(&mut a, view, u32::MAX).await;
    assert_eq!(play_to(&mut b, other, u32::MAX).await, end);
    assert_eq!(end.phase, Phase::Over);

    for (c, n) in [(&mut a, 1), (&mut b, 2)] {
        assert_eq!(refused(c).await, ErrorCode::AlreadyPlayed);
        c.send(json!({"type": "rematch"})).await;
        assert_eq!(c.error().await, ErrorCode::AlreadyPlayed);
        let run = runs.lock().unwrap()[n - 1].clone();
        assert_eq!((run.number, run.rolls), (number, end.rolls_total));
        assert_eq!(run.identity.guest_hash, Some([n as u8; 32]));
        assert!(run.ended_at >= run.started_at);
    }
    // Also after the room is closed.
    drop((a, b));
    s.wait_rooms(0).await;
    let mut c = s.client_as("1").await;
    assert_eq!(refused(&mut c).await, ErrorCode::AlreadyPlayed);
    assert_eq!(runs.lock().unwrap().len(), 2);
}

#[tokio::test]
async fn coming_back_continues_the_run() {
    let (services, runs) = double(DailyStatus::Unknown);
    let s = start_with(cfg(), services).await;
    let (mut c, mut view) = enter(&s, "1").await;
    let (code, key) = (c.code(), c.key.clone());
    let mut others = 0;
    for step in 0.. {
        // Each time in the middle of a turn, before the move is chosen.
        view = play_to(&mut c, view.clone(), view.rolls_total + 3).await;
        if view.phase == Phase::Over {
            break;
        }
        let before = view.clone();
        match step % 4 {
            // The page is closed for long, and the room with it.
            0 => {
                drop(c);
                s.wait_rooms(0).await;
                (c, view) = enter(&s, "1").await;
            }
            // The same with the key instead of the cookie.
            1 => {
                drop(c);
                s.wait_rooms(0).await;
                c = s.client().await;
                c.resume(&code, &key).await;
                view = state(&mut c).await;
            }
            // Leaving, and coming back at once.
            2 => {
                c.send(json!({"type": "leave"})).await;
                while c.recv().await != ServerMsg::Left {}
                (c, view) = enter(&s, "1").await;
            }
            // A second tab takes over.
            _ => {
                let (tab, seen) = enter(&s, "1").await;
                assert_eq!(c.error().await, ErrorCode::NotInRoom);
                (c, view) = (tab, seen);
            }
        }
        assert_eq!(view, before);
        others += 1;
    }
    assert!(others >= 4, "the run was too short to test everything");
    assert_eq!(runs.lock().unwrap().len(), 1);
    // The same moves without a break give the same result.
    let (mut b, view2) = enter(&s, "2").await;
    assert_eq!(play_to(&mut b, view2, u32::MAX).await, view);
}

#[tokio::test]
async fn the_database_is_asked_but_never_waited_for() {
    let (services, _) = double(DailyStatus::Played { rolls: 30 });
    let s = start_with(cfg(), services).await;
    let mut c = s.client_as("1").await;
    assert_eq!(refused(&mut c).await, ErrorCode::AlreadyPlayed);

    let slow = Services {
        daily_status: Arc::new(|_, _| Box::pin(std::future::pending())),
        ..double(DailyStatus::Unknown).0
    };
    let broken = Services {
        daily_status: Arc::new(|_, _| panic!("expected in this test")),
        save_daily: Arc::new(|_| panic!("expected in this test")),
        ..double(DailyStatus::Unknown).0
    };
    for services in [slow, broken] {
        let cfg = Config {
            daily_ask: ms(50),
            ..cfg()
        };
        let s = start_with(cfg, services).await;
        let (mut c, view) = enter(&s, "1").await;
        play_to(&mut c, view, u32::MAX).await;
        c.send(json!({"type": "ping"})).await;
        while c.recv().await != ServerMsg::Pong {}
    }
}

#[tokio::test]
async fn no_seed_no_daily_board() {
    let s = start(fast()).await;
    let mut c = s.client().await;
    assert_eq!(refused(&mut c).await, ErrorCode::DailyOff);
    c.create("online", 2, &[]).await;
}

#[tokio::test]
async fn limits_and_wrong_messages() {
    let (services, _) = double(DailyStatus::NotPlayed);
    let cfg = Config {
        max_daily_rooms: 1,
        max_rooms: 1,
        ..cfg()
    };
    let s = start_with(cfg, services).await;
    let (mut c, _) = enter(&s, "1").await;
    for (msg, code) in [
        (json!({"type": "chat", "text": "hi"}), ErrorCode::BadMessage),
        (
            json!({"type": "place", "cells": [5, 7, 9], "real": 0}),
            ErrorCode::WrongPhase,
        ),
        (
            json!({"type": "move", "token": 0, "die": 0}),
            ErrorCode::WrongPhase,
        ),
        (
            json!({"type": "join", "code": "ZZZZZ", "name": "x"}),
            ErrorCode::RoomNotFound,
        ),
    ] {
        c.send(msg).await;
        assert_eq!(c.error().await, code);
    }
    let mut d = s.client_as("2").await;
    d.send(json!({"type": "join", "code": c.code(), "name": "x"}))
        .await;
    assert_eq!(d.error().await, ErrorCode::AlreadyStarted);
    // Daily rooms are full. Others have their own limit.
    for _ in 0..5 {
        assert_eq!(refused(&mut d).await, ErrorCode::ServerFull);
    }
    assert_eq!(refused(&mut d).await, ErrorCode::RateLimited);
    d.create("online", 2, &[]).await;
    // Someone without cookies can play too, and finds the run only by its key.
    c.send(json!({"type": "leave"})).await;
    while c.recv().await != ServerMsg::Left {}
    s.wait_rooms(1).await;
    let (mut e, view) = enter(&s, "").await;
    let view = play_to(&mut e, view, 2).await;
    let (code, key) = (e.code(), e.key.clone());
    drop(e);
    s.wait_rooms(1).await;
    let mut e = s.client().await;
    e.send(json!({"type": "resume", "code": code, "key": "0".repeat(32)}))
        .await;
    assert_eq!(e.error().await, ErrorCode::RoomNotFound);
    e.resume(&code, &key).await;
    assert_eq!(state(&mut e).await, view);
}
