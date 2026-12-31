//! The JSON shape of every message, against web/src/net/protocol.ts.

use bot::Level;
use engine::{Event, Game, Layout, Length, Move, Options, TrapKind, Traps};
use serde_json::{Value, json};
use server::proto::*;

fn client(json: Value, msg: ClientMsg) {
    assert_eq!(
        serde_json::from_value::<ClientMsg>(json.clone()).unwrap(),
        msg,
        "{json}"
    );
}

fn server(msg: ServerMsg, json: Value) {
    assert_eq!(serde_json::to_value(&msg).unwrap(), json);
}

#[test]
fn client_messages() {
    client(
        json!({"type": "create", "mode": "online", "players": 3, "name": "A", "bots": ["easy", "hard"]}),
        ClientMsg::Create {
            mode: RoomMode::Online,
            players: 3,
            name: "A".into(),
            names: None,
            bots: vec![Level::Easy, Level::Hard],
            options: None,
        },
    );
    client(
        json!({"type": "create", "mode": "online", "players": 4, "name": "A", "bots": [],
            "options": {"length": "blitz", "teams": true, "traps": "mixed"}}),
        ClientMsg::Create {
            mode: RoomMode::Online,
            players: 4,
            name: "A".into(),
            names: None,
            bots: vec![],
            options: Some(Options {
                length: Length::Blitz,
                teams: true,
                traps: Traps::Mixed,
            }),
        },
    );
    client(
        json!({"type": "daily", "name": "A"}),
        ClientMsg::Daily { name: "A".into() },
    );
    for (name, kind) in [
        ("home", TrapKind::Home),
        ("freeze", TrapKind::Freeze),
        ("swap", TrapKind::Swap),
        ("steal", TrapKind::Steal),
    ] {
        client(
            json!({"type": "place", "cells": [3, 4, 5], "real": 1, "trap": name}),
            ClientMsg::Place {
                seat: None,
                cells: [3, 4, 5],
                real: 1,
                trap: Some(kind),
            },
        );
    }
    client(
        json!({"type": "create", "mode": "local", "players": 2, "name": "A", "names": ["A", "B"], "bots": []}),
        ClientMsg::Create {
            mode: RoomMode::Local,
            players: 2,
            name: "A".into(),
            names: Some(vec!["A".into(), "B".into()]),
            bots: vec![],
            options: None,
        },
    );
    client(
        json!({"type": "join", "code": "ABCDE", "name": "B"}),
        ClientMsg::Join {
            code: "ABCDE".into(),
            name: "B".into(),
        },
    );
    client(
        json!({"type": "resume", "code": "ABCDE", "key": "k"}),
        ClientMsg::Resume {
            code: "ABCDE".into(),
            key: "k".into(),
        },
    );
    client(
        json!({"type": "swap_seats", "a": 0, "b": 2}),
        ClientMsg::SwapSeats { a: 0, b: 2 },
    );
    client(json!({"type": "leave"}), ClientMsg::Leave);
    client(json!({"type": "start"}), ClientMsg::Start);
    client(
        json!({"type": "place", "cells": [5, 7, 9], "real": 1}),
        ClientMsg::Place {
            seat: None,
            cells: [5, 7, 9],
            real: 1,
            trap: None,
        },
    );
    client(
        json!({"type": "place", "seat": 2, "cells": [5, 7, 9], "real": 1}),
        ClientMsg::Place {
            seat: Some(2),
            cells: [5, 7, 9],
            real: 1,
            trap: None,
        },
    );
    client(json!({"type": "roll"}), ClientMsg::Roll { seat: None });
    client(
        json!({"type": "roll", "seat": 1}),
        ClientMsg::Roll { seat: Some(1) },
    );
    client(
        json!({"type": "move", "seat": 0, "token": 1, "die": 0}),
        ClientMsg::Move {
            seat: Some(0),
            token: 1,
            die: 0,
        },
    );
    let reactions = [
        ("laugh", Reaction::Laugh),
        ("cry", Reaction::Cry),
        ("angry", Reaction::Angry),
        ("wow", Reaction::Wow),
        ("clap", Reaction::Clap),
        ("oops", Reaction::Oops),
    ];
    for (name, reaction) in reactions {
        client(
            json!({"type": "react", "reaction": name}),
            ClientMsg::React { reaction },
        );
    }
    client(
        json!({"type": "chat", "text": "hi 👍🏽"}),
        ClientMsg::Chat {
            text: "hi 👍🏽".into(),
        },
    );
    client(json!({"type": "rematch"}), ClientMsg::Rematch);
    client(json!({"type": "ping"}), ClientMsg::Ping);
}

fn room() -> (RoomInfo, Value) {
    let player = |seat, kind, level| Player {
        seat,
        name: "N".into(),
        kind,
        level,
        connected: true,
        autopilot: false,
        wants_rematch: false,
        wins: 3,
    };
    let players = vec![
        player(0, PlayerKind::Human, None),
        player(1, PlayerKind::Bot, Some(Level::Medium)),
        player(2, PlayerKind::Open, None),
    ];
    let info = RoomInfo {
        code: "ABCDE".into(),
        mode: RoomMode::Online,
        host: 0,
        started: false,
        options: Options::default(),
        daily: Some(3),
        players,
    };
    let player = |seat: u8, kind: &str, level: Value| {
        json!({
            "seat": seat, "name": "N", "kind": kind, "level": level,
            "connected": true, "autopilot": false, "wants_rematch": false,
            "wins": 3,
        })
    };
    let json = json!({
        "code": "ABCDE", "mode": "online", "host": 0, "started": false, "daily": 3,
        "options": {"length": "normal", "teams": false, "traps": "classic"},
        "players": [
            player(0, "human", Value::Null),
            player(1, "bot", json!("medium")),
            player(2, "open", Value::Null),
        ],
    });
    (info, json)
}

#[test]
fn server_messages() {
    let (info, room_json) = room();
    server(
        ServerMsg::Joined {
            room: info.clone(),
            you: Some(2),
            key: "k".into(),
        },
        json!({"type": "joined", "room": room_json, "you": 2, "key": "k"}),
    );
    server(
        ServerMsg::Joined {
            room: info.clone(),
            you: None,
            key: "k".into(),
        },
        json!({"type": "joined", "room": room_json, "you": null, "key": "k"}),
    );
    server(
        ServerMsg::Room { room: info },
        json!({"type": "room", "room": room_json}),
    );
    server(
        ServerMsg::Reaction {
            seat: 1,
            reaction: Reaction::Wow,
        },
        json!({"type": "reaction", "seat": 1, "reaction": "wow"}),
    );
    let line = ChatLine {
        id: 4,
        seat: 2,
        name: "N".into(),
        text: "🇮🇳".into(),
    };
    let line_json = json!({"id": 4, "seat": 2, "name": "N", "text": "🇮🇳"});
    server(
        ServerMsg::Chat { line: line.clone() },
        json!({"type": "chat", "line": line_json}),
    );
    server(
        ServerMsg::ChatLog { lines: vec![line] },
        json!({"type": "chat_log", "lines": [line_json]}),
    );
    server(ServerMsg::Left, json!({"type": "left"}));
    server(ServerMsg::Pong, json!({"type": "pong"}));

    let codes = [
        (ErrorCode::BadMessage, "bad_message"),
        (ErrorCode::RoomNotFound, "room_not_found"),
        (ErrorCode::RoomFull, "room_full"),
        (ErrorCode::AlreadyStarted, "already_started"),
        (ErrorCode::NotHost, "not_host"),
        (ErrorCode::NotInRoom, "not_in_room"),
        (ErrorCode::RateLimited, "rate_limited"),
        (ErrorCode::ServerFull, "server_full"),
        (ErrorCode::BadKey, "bad_key"),
        (ErrorCode::WrongPhase, "wrong_phase"),
        (ErrorCode::NotYourTurn, "not_your_turn"),
        (ErrorCode::AlreadyPlaced, "already_placed"),
        (ErrorCode::BadMarkers, "bad_markers"),
        (ErrorCode::BadDice, "bad_dice"),
        (ErrorCode::IllegalMove, "illegal_move"),
        (ErrorCode::UnknownSeat, "unknown_seat"),
        (ErrorCode::BadOptions, "bad_options"),
        (ErrorCode::AlreadyPlayed, "already_played"),
        (ErrorCode::DailyOff, "daily_off"),
    ];
    for (code, name) in codes {
        server(
            ServerMsg::Error { code },
            json!({"type": "error", "code": name}),
        );
    }
}

#[test]
fn update_message() {
    let mut game = Game::new(&[0, 2], 0, Layout::standard());
    game.place(0, [5, 7, 9], 1).unwrap();
    game.place(2, [7, 9, 11], 0).unwrap();
    let events = game.roll(0, [2, 6]).unwrap();
    assert_eq!(
        events,
        [Event::Rolled {
            seat: 0,
            dice: [2, 6]
        }]
    );
    let update = ServerMsg::Update {
        seq: 7,
        events,
        view: game.view(Some(0)),
        ms_left: Some(900),
        clock_ms: Some(0),
    };
    let json = serde_json::to_value(&update).unwrap();
    assert_eq!(json["type"], "update");
    assert_eq!(json["seq"], 7);
    assert_eq!(json["ms_left"], 900);
    assert_eq!(json["clock_ms"], 0);
    assert_eq!(
        json["events"],
        json!([{"type": "rolled", "seat": 0, "dice": [2, 6]}])
    );
    let view = &json["view"];
    assert_eq!(view["phase"], "moving");
    assert_eq!(view["dice"], json!([2, 6]));
    assert_eq!(
        view["seats"][1],
        json!({"seat": 2, "placed": true, "tokens": [0, -1]})
    );
    assert!(
        view["legal"]
            .as_array()
            .unwrap()
            .contains(&json!({"token": 1, "die": 1}))
    );
    assert_eq!(view["layout"]["ladders"][0].as_array().unwrap().len(), 2);
    let real = |owner: u8, cell: u8| {
        let markers = view["markers"].as_array().unwrap();
        markers
            .iter()
            .find(|m| m["owner"] == owner && m["cell"] == cell)
            .unwrap()["real"]
            .clone()
    };
    assert_eq!(real(0, 7), json!(true));
    assert_eq!(real(0, 5), json!(false));
    assert_eq!(real(2, 7), Value::Null);

    let none = ServerMsg::Update {
        seq: 8,
        events: game.play(0, Move { token: 0, die: 0 }).unwrap(),
        view: game.view(None),
        ms_left: None,
        clock_ms: None,
    };
    let json = serde_json::to_value(&none).unwrap();
    assert_eq!(json["ms_left"], Value::Null);
    assert_eq!(json["clock_ms"], Value::Null);
}
