//! Room options: checks, blitz timing and what partners may see.

mod common;

use common::*;
use engine::{Event, GameView, Length, Options, Phase, TrapKind, Traps};
use serde_json::json;
use server::{
    Config,
    proto::{ErrorCode, ServerMsg},
};

const BLITZ: Options = Options {
    length: Length::Blitz,
    teams: false,
    traps: Traps::Classic,
};
const TEAMS: Options = Options {
    length: Length::Normal,
    teams: true,
    traps: Traps::Mixed,
};

/// Events, view, `ms_left` and `clock_ms` of the next update.
async fn update(c: &mut Client) -> (Vec<Event>, GameView, Option<u64>, Option<u64>) {
    loop {
        if let ServerMsg::Update {
            events,
            view,
            ms_left,
            clock_ms,
            ..
        } = c.recv().await
        {
            return (events, view, ms_left, clock_ms);
        }
    }
}

#[tokio::test]
async fn options_are_checked() {
    let s = start(fast()).await;
    let mut c = s.client().await;
    let create = |mode: &str, players: u8, options: serde_json::Value| {
        json!({"type": "create", "mode": mode, "players": players, "name": "A",
            "bots": [], "options": options})
    };
    let teams = json!({"length": "normal", "teams": true, "traps": "classic"});
    for players in [2, 3] {
        for mode in ["online", "local"] {
            c.send(create(mode, players, teams.clone())).await;
            assert_eq!(c.error().await, ErrorCode::BadOptions);
        }
    }
    for bad in [json!({"length": "long"}), json!({"teams": true}), json!(7)] {
        c.send(create("online", 4, bad)).await;
        assert_eq!(c.error().await, ErrorCode::BadMessage);
    }
    c.send(create("daily", 2, json!(null))).await;
    assert_eq!(c.error().await, ErrorCode::BadMessage);

    // An old client sends no options and no trap kind.
    c.create("online", 2, &["easy"]).await;
    assert_eq!(c.room.as_ref().unwrap().options, Options::default());
    c.send(json!({"type": "start"})).await;
    c.send(json!({"type": "place", "cells": [5, 7, 9], "real": 0, "trap": "steal"}))
        .await;
    assert_eq!(c.error().await, ErrorCode::BadMarkers);
    c.send(json!({"type": "place", "cells": [5, 7, 9], "real": 0}))
        .await;
    let view = c.view_where(|v| v.phase == Phase::Rolling).await;
    let own = view.markers.iter().find(|m| m.real == Some(true)).unwrap();
    assert_eq!(own.kind, Some(TrapKind::Home));
}

#[tokio::test]
async fn partners_see_each_other_and_nobody_else() {
    let s = start(fast()).await;
    let mut all = vec![s.client().await];
    all[0].create_with("online", 4, &[], TEAMS).await;
    let code = all[0].code();
    for _ in 1..4 {
        let mut c = s.client().await;
        c.join(&code).await;
        all.push(c);
    }
    all[0].send(json!({"type": "start"})).await;
    let place = json!({"type": "place", "cells": [5, 7, 9], "real": 1, "trap": "freeze"});
    all[0].send(place).await;
    for c in &mut all {
        let view = c.view_where(|v| v.seats[0].placed).await;
        let kinds: Vec<_> = view.markers.iter().map(|m| m.kind).collect();
        if c.you.unwrap() % 2 == 0 {
            assert_eq!(kinds, [None, Some(TrapKind::Freeze), None]);
        } else {
            assert!(kinds.is_empty());
        }
    }
    // The same after a reconnect.
    for (seat, count) in [(2, 3), (3, 0)] {
        let mut c = s.client().await;
        let old = all.iter().find(|c| c.you == Some(seat)).unwrap();
        c.resume(&code, &old.key).await;
        assert_eq!(update(&mut c).await.1.markers.len(), count);
    }
}

#[tokio::test]
async fn local_games_with_all_options() {
    let s = start(Config {
        blitz_clock: ms(50),
        ..fast()
    })
    .await;
    let mut c = s.client().await;
    let options = Options {
        length: Length::Blitz,
        ..TEAMS
    };
    c.create_with("local", 4, &["medium"], options).await;
    // `check_secrets` makes sure that the shared screen shows none of the flags.
    let view = c.play_out().await;
    assert_eq!(view.winners.len(), 2);
}

#[tokio::test]
async fn blitz_has_a_clock_and_short_turns() {
    let s = start(Config {
        blitz_clock: ms(700),
        ..fast()
    })
    .await;
    let mut all = vec![s.client().await, s.client().await];
    all[0].create_with("online", 2, &[], BLITZ).await;
    let code = all[0].code();
    all[1].join(&code).await;
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        let (_, view, ms_left, clock) = update(c).await;
        assert!((24_000..=25_000).contains(&ms_left.unwrap()));
        assert_eq!(clock, Some(700), "it waits for the placement");
        c.react_to(&view).await;
    }
    let c = &mut all[0];
    loop {
        let (_, view, ms_left, clock) = update(c).await;
        if view.phase == Phase::Rolling {
            assert!((7_000..=8_000).contains(&ms_left.unwrap()));
            assert!((400..=700).contains(&clock.unwrap()));
            break;
        }
    }
    // The clock goes on while a player is away, and is right on the return.
    tokio::time::sleep(ms(200)).await;
    let key = all[1].key.clone();
    all[1] = s.client().await;
    all[1].resume(&code, &key).await;
    let (_, _, _, clock) = update(&mut all[1]).await;
    assert!((100..=500).contains(&clock.unwrap()), "{clock:?}");

    // Nobody moves. The clock runs out in the middle of a step, which keeps
    // its own time.
    let c = &mut all[0];
    let (events, view, ms_left, clock) = loop {
        let next = update(c).await;
        if !next.0.is_empty() {
            break next;
        }
    };
    assert_eq!((events, clock), (vec![Event::TimeUp], Some(0)));
    assert!(ms_left.unwrap() < 7_700);
    // One round, then it is over.
    c.react_to(&view).await;
    let (_, views) = play_all(all).await;
    assert!(views[0].rolls_total <= 6);
    assert_eq!(views[0].winners.len(), 1);
}

#[tokio::test]
async fn blitz_against_a_bot_has_only_the_game_clock() {
    let s = start(Config {
        blitz_clock: ms(400),
        blitz_turn: ms(20),
        disconnect_grace: ms(20),
        ..fast()
    })
    .await;
    let mut c = s.client().await;
    c.create_with("online", 2, &["easy"], BLITZ).await;
    let (code, key) = (c.code(), c.key.clone());
    c.send(json!({"type": "start"})).await;
    let mut view = update(&mut c).await.1;
    c.react_to(&view).await;
    while view.phase == Phase::Placing {
        view = update(&mut c).await.1;
    }
    // Away: the game waits, and so does its clock.
    c.ws.close(None).await.unwrap();
    tokio::time::sleep(ms(600)).await;
    let mut c = s.client().await;
    c.resume(&code, &key).await;
    let (_, _, ms_left, clock) = update(&mut c).await;
    assert_eq!(ms_left, None);
    assert!(clock.unwrap() > 100, "{clock:?}");
    // Back: it runs, although the player does nothing.
    let (events, view, ms_left, clock) = update(&mut c).await;
    assert_eq!(events, [Event::TimeUp]);
    assert_eq!((ms_left, clock), (None, Some(0)));
    c.react_to(&view).await;
    c.play_out().await;
}
