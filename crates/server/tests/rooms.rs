//! Lobby, lost connections, timers and limits.

mod common;

use common::*;
use engine::Phase;
use futures_util::SinkExt;
use serde_json::json;
use server::{
    CLOSE_REPLACED, Config,
    proto::{ErrorCode, PlayerKind, ServerMsg},
};
use tokio_tungstenite::tungstenite::Message;

#[tokio::test]
async fn join_errors() {
    let s = start(Config {
        max_rooms: 2,
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    let code = all[0].code();
    let mut c = s.client().await;
    c.send(json!({"type": "roll"})).await;
    assert_eq!(c.error().await, ErrorCode::NotInRoom);
    c.send(json!({"type": "join", "code": "ZZZZZZ", "name": "X"}))
        .await;
    assert_eq!(c.error().await, ErrorCode::RoomNotFound);
    c.send(json!({"type": "join", "code": code, "name": "X"}))
        .await;
    assert_eq!(c.error().await, ErrorCode::RoomFull);
    c.send(json!({"type": "resume", "code": code, "key": "0".repeat(32)}))
        .await;
    assert_eq!(c.error().await, ErrorCode::BadKey);
    all[0].send(json!({"type": "start"})).await;
    all[0].room_where(|r| r.started).await;
    c.send(json!({"type": "join", "code": code, "name": "X"}))
        .await;
    assert_eq!(c.error().await, ErrorCode::AlreadyStarted);
    all[0].send(json!({"type": "start"})).await;
    assert_eq!(all[0].error().await, ErrorCode::AlreadyStarted);

    c.create("online", 2, &[]).await;
    let mut d = s.client().await;
    let create = json!({"type": "create", "mode": "online", "players": 2, "name": "", "bots": []});
    d.send(create).await;
    assert_eq!(d.error().await, ErrorCode::ServerFull);
    // A code works in any case and with spaces around it.
    let code = format!(" {} ", c.code().to_lowercase());
    d.send(json!({"type": "join", "code": code, "name": "\u{7} a very long name indeed"}))
        .await;
    d.joined().await;
    assert_eq!(d.room.as_ref().unwrap().players[1].name, "a very long name");
    // Joining again does not take another seat.
    d.send(json!({"type": "join", "code": c.code(), "name": "again"}))
        .await;
    d.joined().await;
    assert_eq!(d.you, Some(2));
}

#[tokio::test]
async fn entering_another_room_leaves_the_old_one() {
    let s = start(fast()).await;
    let mut all = s.lobby(3, 2, &[]).await;
    let other = s.lobby(2, 1, &[]).await;
    all[0]
        .send(json!({"type": "join", "code": other[0].code(), "name": "X"}))
        .await;
    let room = all[1].room_where(|r| r.host == 1).await;
    assert_eq!(room.players[0].kind, PlayerKind::Open);
    // The first message about the new room is not mixed with a `left`.
    while !matches!(all[0].recv().await, ServerMsg::Joined { .. }) {}
    assert!(matches!(all[0].recv().await, ServerMsg::ChatLog { .. }));
    all[0].send(json!({"type": "ping"})).await;
    assert_eq!(all[0].recv().await, ServerMsg::Pong);
    assert_eq!(all[0].code(), other[0].code());
}

#[tokio::test]
async fn connection_limit() {
    let s = start(Config {
        max_conns: 1,
        ..fast()
    })
    .await;
    let mut a = s.client().await;
    a.create("online", 2, &[]).await;
    let mut b = s.client().await;
    assert_eq!(b.error().await, ErrorCode::ServerFull);
    assert!(b.try_recv().await.is_none());
}

#[tokio::test]
async fn host_handover() {
    let s = start(Config {
        disconnect_grace: ms(80),
        ..fast()
    })
    .await;
    let mut all = s.lobby(3, 3, &[]).await;
    let code = all[0].code();
    let key = all[1].key.clone();
    all[0].send(json!({"type": "leave"})).await;
    let room = all[2].room_where(|r| r.host == 1).await;
    assert_eq!(room.players[0].kind, PlayerKind::Open);

    // A host whose connection is lost keeps the seat, but not the host role.
    drop(all.remove(1));
    all[1]
        .room_where(|r| r.host == 2 && !r.players[1].connected)
        .await;
    let mut back = s.client().await;
    back.send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    back.joined().await;
    assert_eq!(back.you, Some(1));
    all[1].send(json!({"type": "start"})).await;
    back.view_where(|v| v.phase == Phase::Placing).await;
}

#[tokio::test]
async fn resume_after_a_lost_connection() {
    let s = start(Config {
        disconnect_grace: ms(80),
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        let view = c.view_where(|v| v.phase == Phase::Placing).await;
        c.react_to(&view).await;
    }
    all[1].view_where(|v| v.phase == Phase::Rolling).await;
    let mut lost = all.pop().unwrap();
    let (code, key) = (lost.code(), lost.key.clone());
    lost.ws.close(None).await.unwrap();
    drop(lost);
    let mut host = all.pop().unwrap();
    let room = host.room_where(|r| !r.players[1].connected).await;
    assert!(!room.players[1].autopilot);
    host.room_where(|r| r.players[1].autopilot).await;

    let mut back = s.client().await;
    back.send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    back.joined().await;
    let player = &back.room.as_ref().unwrap().players[1];
    assert!(player.connected && !player.autopilot);
    match back.recv().await {
        ServerMsg::Update { events, view, .. } => {
            assert!(events.is_empty());
            assert_eq!(view.markers.iter().filter(|m| m.real.is_some()).count(), 3);
        }
        other => panic!("expected an update, got {other:?}"),
    }

    // A second socket with the same key takes over, and the first one is told.
    let mut third = s.client().await;
    third
        .send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    third.joined().await;
    assert_eq!(back.error().await, ErrorCode::NotInRoom);
    loop {
        if let Message::Close(frame) = back.raw().await.unwrap() {
            assert_eq!(u16::from(frame.unwrap().code), CLOSE_REPLACED);
            break;
        }
    }
    // Seat 0 is still to roll, so both can play on to the end.
    host.send(json!({"type": "roll"})).await;
    let (_, views) = play_all(vec![host, third]).await;
    assert_eq!(views[0].ranking, views[1].ranking);
}

#[tokio::test]
async fn autopilot_after_timeouts() {
    let cfg = Config {
        turn: ms(60),
        place: ms(60),
        bot_roll_delay: ms(30),
        ..fast()
    };
    let s = start(cfg).await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    // Nobody places: random markers. Then nobody plays: autopilot for both.
    let view = all[0].view_where(|v| v.phase == Phase::Rolling).await;
    assert_eq!(view.markers.len(), 6);
    all[0]
        .room_where(|r| r.players.iter().all(|p| p.autopilot))
        .await;
    // Any attempt to play ends it, even when it is not this player's turn.
    all[1].send(json!({"type": "roll"})).await;
    all[0]
        .room_where(|r| r.players[0].autopilot && !r.players[1].autopilot)
        .await;
    // The bots finish the game for absent players.
    all[0].view_where(|v| v.phase == Phase::Over).await;
}

#[tokio::test]
async fn steps_have_a_time_limit_in_the_update() {
    let s = start(fast()).await;
    let mut all = s.lobby(3, 2, &["easy"]).await;
    all[0].send(json!({"type": "start"})).await;
    let view = all[1].view_where(|v| v.phase == Phase::Placing).await;
    all[1].react_to(&view).await;
    let c = &mut all[0];
    loop {
        if let ServerMsg::Update { view, ms_left, .. } = c.recv().await {
            let limit = if view.phase == Phase::Placing {
                45_000
            } else {
                20_000
            };
            let left = ms_left.unwrap();
            assert!(left <= limit && left > limit - 5_000, "{left}");
            if view.phase == Phase::Rolling {
                break;
            }
            c.react_to(&view).await;
        }
    }
}

#[tokio::test]
async fn reactions() {
    let s = start(Config {
        react_every: ms(150),
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    let react = json!({"type": "react", "reaction": "clap"});
    all[1].send(react.clone()).await;
    all[1].send(react.clone()).await;
    assert!(matches!(
        all[1].recv().await,
        ServerMsg::Reaction { seat: 2, .. }
    ));
    assert_eq!(all[1].error().await, ErrorCode::RateLimited);
    tokio::time::sleep(ms(160)).await;
    all[1].send(react).await;
    assert!(matches!(
        all[1].recv().await,
        ServerMsg::Reaction { seat: 2, .. }
    ));
}

#[tokio::test]
async fn bad_input_never_breaks_the_server() {
    let s = start(fast()).await;
    let mut all = s.lobby(2, 2, &[]).await;
    let c = &mut all[0];
    let bad = [
        "",
        "{",
        "null",
        "[]",
        "42",
        "{}",
        r#"{"type":"nope"}"#,
        r#"{"type":"move"}"#,
        r#"{"type":"place","cells":[1,2],"real":0}"#,
        r#"{"type":"place","cells":[1,2,300],"real":0}"#,
        r#"{"type":"place","cells":[1,2,3],"real":-1}"#,
        r#"{"type":"react","reaction":"<b>"}"#,
        r#"{"type":"create","mode":"online","players":9,"name":"x","bots":[]}"#,
        r#"{"type":"create","mode":"local","players":2,"name":"x","bots":["easy","easy"]}"#,
    ];
    for text in bad {
        c.ws.send(Message::text(text)).await.unwrap();
        assert_eq!(c.error().await, ErrorCode::BadMessage, "{text}");
    }
    c.ws.send(Message::text("[".repeat(2000))).await.unwrap();
    assert_eq!(c.error().await, ErrorCode::BadMessage);
    c.ws.send(Message::binary(vec![0xff; 10])).await.unwrap();
    assert_eq!(c.error().await, ErrorCode::BadMessage);

    c.send(json!({"type": "roll"})).await;
    assert_eq!(c.error().await, ErrorCode::WrongPhase);
    c.send(json!({"type": "start"})).await;
    for (cells, real) in [
        ([255, 254, 253], 0),
        ([3, 3, 4], 0),
        ([3, 4, 5], 9),
        ([0, 3, 4], 1),
    ] {
        c.send(json!({"type": "place", "cells": cells, "real": real}))
            .await;
        assert_eq!(c.error().await, ErrorCode::BadMarkers);
    }
    c.send(json!({"type": "move", "seat": 200, "token": 255, "die": 255}))
        .await;
    assert_eq!(c.error().await, ErrorCode::WrongPhase);
    c.send(json!({"type": "ping"})).await;
    assert_eq!(c.recv().await, ServerMsg::Pong);

    // Wild numbers in the right phase and turn.
    c.send(json!({"type": "place", "cells": [3, 4, 5], "real": 0}))
        .await;
    let view = all[1].view_where(|v| v.phase == Phase::Placing).await;
    all[1].react_to(&view).await;
    let c = &mut all[0];
    c.view_where(|v| v.phase == Phase::Rolling).await;
    c.send(json!({"type": "roll"})).await;
    c.view_where(|v| v.phase == Phase::Moving).await;
    for (token, die) in [(255, 255), (0, 2), (2, 0)] {
        c.send(json!({"type": "move", "token": token, "die": die}))
            .await;
        assert_eq!(c.error().await, ErrorCode::IllegalMove);
    }

    // Too big: the socket is closed, and the room and the server live on.
    c.send(json!({"type": "join", "code": "A".repeat(3000), "name": ""}))
        .await;
    while c.try_recv().await.is_some() {}
    all[1].room_where(|r| !r.players[0].connected).await;
    assert_eq!(s.health().await["ok"], true);
}

#[tokio::test]
async fn a_flood_is_cut_off() {
    let limits = Config::default();
    let cfg = Config {
        msgs_per_sec: limits.msgs_per_sec,
        msg_burst: limits.msg_burst,
        ..fast()
    };
    let s = start(cfg).await;
    let mut c = s.client().await;
    let ping = || Message::text(r#"{"type":"ping"}"#);
    // Over the limit, but not enough to be cut off: every answer arrives.
    for _ in 0..60 {
        c.ws.send(ping()).await.unwrap();
    }
    let (mut pongs, mut errors) = (0, 0);
    while pongs < 20 || errors < 1 {
        match c.recv().await {
            ServerMsg::Pong => pongs += 1,
            ServerMsg::Error {
                code: ErrorCode::RateLimited,
            } => errors += 1,
            other => panic!("unexpected {other:?}"),
        }
    }
    // Now the server closes. The last answers may be lost, because it does not
    // read the rest of the flood, which resets the connection.
    for _ in 0..200 {
        if c.ws.send(ping()).await.is_err() {
            break;
        }
    }
    while let Some(msg) = c.try_recv().await {
        pongs += usize::from(msg == ServerMsg::Pong);
    }
    assert!(pongs < 60, "{pongs} pongs");
    assert_eq!(s.health().await["ok"], true);
}

#[tokio::test]
async fn unused_rooms_are_closed() {
    let s = start(Config {
        idle_room: ms(100),
        finished_room: ms(100),
        ..fast()
    })
    .await;
    let mut c = s.client().await;
    c.create("online", 2, &[]).await;
    let (code, key) = (c.code(), c.key.clone());
    assert_eq!(s.health().await["rooms"], 1);
    drop(c);
    s.wait_rooms(0).await;
    let mut c = s.client().await;
    c.send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    assert_eq!(c.error().await, ErrorCode::RoomNotFound);

    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    let (mut all, _) = play_all(all).await;
    while all[0].recv().await != ServerMsg::Left {}
    all[0].send(json!({"type": "rematch"})).await;
    assert_eq!(all[0].error().await, ErrorCode::NotInRoom);
    s.wait_rooms(0).await;
}
