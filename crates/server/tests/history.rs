//! The game records that the server hands over for storage.

mod common;

use std::sync::{Arc, Mutex};

use accounts::{GameMode, GameRecord, Identity};
use common::*;
use engine::{Event, Game, Layout, Length, Move, Options, Phase, Seat, Traps};
use serde_json::json;
use server::{Config, Services};

type Records = Arc<Mutex<Vec<GameRecord>>>;

/// Keeps the records. The cookie `s=7` is the session hash `[7; 32]`, and `g=7`
/// the guest hash.
fn double() -> (Services, Records) {
    let records = Records::default();
    let kept = records.clone();
    let services = Services {
        identify: Arc::new(|headers| {
            let cookie = headers.get("cookie").and_then(|c| c.to_str().ok());
            let hash = |name| Some([cookie?.strip_prefix(name)?.parse().ok()?; 32]);
            Identity {
                session_hash: hash("s="),
                guest_hash: hash("g="),
            }
        }),
        record: Arc::new(move |game| kept.lock().unwrap().push(game)),
        ..Services::none()
    };
    (services, records)
}

fn session(n: u8) -> Option<Identity> {
    Some(Identity {
        session_hash: Some([n; 32]),
        guest_hash: None,
    })
}

async fn wait_for(records: &Records, count: usize) -> Vec<GameRecord> {
    for _ in 0..500 {
        if records.lock().unwrap().len() >= count {
            break;
        }
        tokio::time::sleep(ms(10)).await;
    }
    // Time for a wrong extra record to show up.
    tokio::time::sleep(ms(30)).await;
    let records = records.lock().unwrap().clone();
    assert_eq!(records.len(), count);
    records
}

/// Plays the record again on a new board. The engine must produce the same
/// events and the same result, so nothing is missing or in the wrong order.
fn replay(r: &GameRecord) {
    let seats: Vec<Seat> = r.players.iter().map(|p| p.seat).collect();
    let is_turn = |e: &&Event| matches!(e, Event::Turn { .. });
    let mut recorded = r.events.iter().map(|e| &e.event);
    let Some(Event::Turn { seat: first }) = recorded.clone().find(is_turn) else {
        panic!("no first turn");
    };
    let mut game = Game::with_options(&seats, *first, Layout::standard(), r.options).unwrap();
    let mut again = Vec::new();
    let mut traps = r.traps.clone();
    while let Some(event) = recorded.next() {
        let events = match *event {
            Event::Placed { seat } => {
                let next = traps.iter().position(|m| m.0 == seat).unwrap();
                let (_, cell, kind) = traps.remove(next);
                game.place_trap(seat, cell, kind)
            }
            Event::TimeUp => game.time_up(),
            Event::Rolled { seat, die } => game.roll(seat, die),
            Event::Moved { seat, token, .. } => game.play(seat, Move { token }),
            _ => panic!("unexpected {event:?}"),
        }
        .unwrap();
        for expected in &events[1..] {
            assert_eq!(recorded.next(), Some(expected));
        }
        again.extend(events);
    }
    assert_eq!(again.len(), r.events.len());
    assert_eq!(game.view(None).ranking, r.ranking);
    assert_eq!(game.view(None).winners, r.winners);
    assert_eq!(game.phase() == Phase::Over, r.finished);
    assert!(r.events.is_sorted_by_key(|e| e.ms));
    assert!(r.ended_at >= r.started_at);
}

async fn pair(s: &Server, players: u8, bots: &[&str]) -> Vec<Client> {
    let mut host = s.client_as("s=1").await;
    host.create("online", players, bots).await;
    let mut guest = s.client_as("g=2").await;
    guest
        .send(json!({"type": "join", "code": host.code(), "name": "Guest"}))
        .await;
    guest.joined().await;
    vec![host, guest]
}

#[tokio::test]
async fn full_game_then_rematch() {
    let (services, records) = double();
    let s = start_with(fast(), services).await;
    let mut all = pair(&s, 3, &["hard"]).await;
    all[0].send(json!({"type": "start"})).await;
    let (mut all, _) = play_all(all).await;
    for c in &mut all {
        c.send(json!({"type": "rematch"})).await;
    }
    let (all, views) = play_all(all).await;
    // Leaving after the end adds nothing.
    drop(all);
    let both = wait_for(&records, 2).await;
    for (r, no) in both.iter().zip([1, 2]) {
        assert_eq!(
            (r.mode, r.game_no, r.finished),
            (GameMode::Online, no, true)
        );
        let players: Vec<_> = r
            .players
            .iter()
            .map(|p| (p.seat, p.name.as_str(), p.bot.as_deref()))
            .collect();
        let bot_name = r.players[2].name.as_str();
        let expected = [
            (0, "Host", None),
            (1, "Guest", None),
            (2, bot_name, Some("hard")),
        ];
        assert_eq!(players, expected);
        assert_eq!(r.players[0].identity, session(1));
        let guest = r.players[1].identity.clone().unwrap();
        assert_eq!(
            (guest.session_hash, guest.guest_hash),
            (None, Some([2; 32]))
        );
        assert_eq!(r.players[2].identity, None);
        assert!(
            r.players
                .iter()
                .all(|p| !p.left_early && p.autopilot_turns == 0)
        );
        assert_eq!(r.traps.len(), 3);
        replay(r);
    }
    assert_eq!(both[1].ranking, views[0].ranking);
}

#[tokio::test]
async fn a_player_who_leaves_early_is_kept() {
    let (services, records) = double();
    let s = start_with(fast(), services).await;
    let mut all = pair(&s, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        let view = c.view_where(|v| v.phase == Phase::Placing).await;
        c.react_to(&view).await;
    }
    let mut guest = all.pop().unwrap();
    guest.view_where(|v| v.phase == Phase::Rolling).await;
    guest.send(json!({"type": "leave"})).await;
    // The leaving repeats the current view, and the host must act on it once.
    let host = &mut all[0];
    host.room_where(|r| r.players[1].level.is_some()).await;
    let view = host.view_where(|_| true).await;
    host.react_to(&view).await;
    let (mut all, _) = play_all(all).await;
    all[0].send(json!({"type": "rematch"})).await;
    play_all(all).await;

    let both = wait_for(&records, 2).await;
    let p = &both[0].players[1];
    assert_eq!(
        (p.name.as_str(), &p.bot, p.left_early),
        ("Guest", &None, true)
    );
    assert_eq!(p.identity.as_ref().unwrap().guest_hash, Some([2; 32]));
    assert!(both[0].finished && !both[0].players[0].left_early);
    replay(&both[0]);
    // In the rematch the seat belongs to the bot.
    let p = &both[1].players[1];
    assert_eq!(p.bot.as_deref(), Some("medium"));
    assert_eq!((&p.identity, p.left_early), (&None, false));
}

#[tokio::test]
async fn abandoned_games_are_recorded_as_not_finished() {
    let (services, records) = double();
    let cfg = Config {
        idle_room: ms(60),
        ..fast()
    };
    let s = start_with(cfg, services).await;
    // A lobby that never started has no record.
    let mut lobby = pair(&s, 2, &[]).await;
    for c in &mut lobby {
        c.send(json!({"type": "leave"})).await;
    }
    s.wait_rooms(0).await;

    // Everybody presses "leave" while placing. One had placed already.
    let mut all = pair(&s, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    let view = all[1].view_where(|v| v.phase == Phase::Placing).await;
    all[1].react_to(&view).await;
    all[1].view_where(|v| v.seats[1].placed).await;
    for c in &mut all {
        c.send(json!({"type": "leave"})).await;
    }
    let r = &wait_for(&records, 1).await[0];
    assert!(!r.finished && r.ranking.is_empty());
    assert!(
        r.players
            .iter()
            .all(|p| p.left_early && p.identity.is_some())
    );
    assert!(r.traps.iter().any(|m| m.0 == 2));

    // Everybody closes the page, and the room is closed later.
    let mut all = pair(&s, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        let view = c.view_where(|v| v.phase == Phase::Placing).await;
        c.react_to(&view).await;
    }
    all[0].view_where(|v| v.phase == Phase::Rolling).await;
    drop(all);
    let r = &wait_for(&records, 2).await[1];
    assert!(!r.finished && r.players.iter().all(|p| p.left_early));
    assert_eq!(r.traps.len(), 2);
    replay(r);
}

#[tokio::test]
async fn local_games_have_no_identity() {
    let (services, records) = double();
    let s = start_with(fast(), services).await;
    let mut c = s.client_as("s=1").await;
    c.create("local", 3, &["easy"]).await;
    c.play_out().await;
    let r = &wait_for(&records, 1).await[0];
    assert_eq!((r.mode, r.finished), (GameMode::Local, true));
    assert!(r.players.iter().all(|p| p.identity.is_none()));
    assert_eq!(r.players[1].name, "Second");
    assert_eq!(r.players[2].bot.as_deref(), Some("easy"));
    replay(r);
}

#[tokio::test]
async fn autopilot_turns_and_new_identity() {
    let (services, records) = double();
    let cfg = Config {
        turn: ms(30),
        place: ms(300),
        ..fast()
    };
    let s = start_with(cfg, services).await;
    let mut all = pair(&s, 2, &[]).await;
    // Signing in reconnects the socket. A reconnect without cookies keeps that.
    for cookie in ["s=9", ""] {
        let mut again = s.client_as(cookie).await;
        let (code, key) = (all[1].code(), all[1].key.clone());
        again
            .send(json!({"type": "resume", "code": code, "key": key}))
            .await;
        again.joined().await;
        all[1] = again;
        if cookie == "s=9" {
            all[0].send(json!({"type": "start"})).await;
            all[0].view_where(|v| v.phase == Phase::Placing).await;
        }
    }
    // Nobody does anything: the server places and plays for both.
    all[0].view_where(|v| v.phase == Phase::Over).await;
    let r = &wait_for(&records, 1).await[0];
    assert_eq!(r.players[1].identity, session(9));
    replay(r);
    for p in &r.players {
        let turns = r
            .events
            .iter()
            .filter(|e| matches!(e.event, Event::Turn { seat } if seat == p.seat))
            .count();
        assert_eq!(p.autopilot_turns as usize, turns);
    }
}

#[tokio::test]
async fn a_failing_record_does_not_hurt_the_room() {
    let services = Services {
        record: Arc::new(|_| panic!("expected in this test")),
        ..Services::none()
    };
    let s = start_with(fast(), services).await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    let (mut all, _) = play_all(all).await;
    for c in &mut all {
        c.send(json!({"type": "rematch"})).await;
    }
    play_all(all).await;
}

/// Whole games with every combination of the room options, some with bots.
/// Every frame goes through `Client::check_secrets`.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn all_options_from_start_to_rematch() {
    let (services, records) = double();
    let cfg = Config {
        blitz_clock: ms(40),
        ..fast()
    };
    let s = start_with(cfg, services).await;
    let games = (0..16).map(|i| {
        let s = &s;
        async move {
            let options = Options {
                length: [Length::Normal, Length::Blitz][i & 1],
                teams: i & 2 != 0,
                traps: [Traps::Classic, Traps::Mixed][i >> 2 & 1],
                pieces: (i % 4) as u8 + 1,
            };
            let bots: &[&str] = if i < 8 { &[] } else { &["easy", "hard"] };
            let mut all = vec![s.client().await];
            all[0].create_with("online", 4, bots, options).await;
            for _ in 1..4 - bots.len() {
                let mut c = s.client().await;
                c.join(&all[0].code()).await;
                all.push(c);
            }
            all[0].send(json!({"type": "start"})).await;
            let (mut all, first) = play_all(all).await;
            for c in &mut all {
                c.send(json!({"type": "rematch"})).await;
            }
            let (all, second) = play_all(all).await;
            let mut wins = [0; 4];
            for view in [&first[0], &second[0]] {
                assert_eq!(view.options, options, "a rematch keeps the options");
                assert_eq!(view.winners.len(), if options.teams { 2 } else { 1 });
                for &seat in &view.winners {
                    wins[usize::from(seat)] += 1;
                }
            }
            for mut c in all {
                let room = c
                    .room_where(|r| r.players.iter().map(|p| p.wins).eq(wins))
                    .await;
                assert_eq!(room.options, options);
            }
        }
    });
    futures_util::future::join_all(games).await;
    let records = wait_for(&records, 32).await;
    for r in &records {
        replay(r);
        assert_eq!(r.traps.len(), if r.options.pieces == 1 { 8 } else { 4 });
    }
    let kinds = |traps| {
        let all = records.iter().filter(move |r| r.options.traps == traps);
        all.flat_map(|r| r.traps.iter().map(|m| m.2))
            .collect::<std::collections::HashSet<_>>()
    };
    assert_eq!(kinds(Traps::Classic).len(), 1);
    assert_eq!(kinds(Traps::Mixed).len(), 4);
    let timed_out = |r: &&GameRecord| r.events.iter().any(|e| e.event == Event::TimeUp);
    assert!(records.iter().filter(timed_out).count() > 0);
}

/// A place that is decided stays, whoever leaves after it.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn who_has_finished_may_leave() {
    let (services, records) = double();
    let s = start_with(fast(), services).await;
    let mut wins = 0;
    for game in 1..=12 {
        let mut c = s.client_as("s=1").await;
        c.create("online", 4, &["easy", "easy", "easy"]).await;
        c.send(json!({"type": "start"})).await;
        // Plays until the human has a place or the game is over.
        let view = loop {
            let view = c.view_where(|_| true).await;
            if view.phase == Phase::Over || view.ranking.contains(&0) {
                break view;
            }
            c.react_to(&view).await;
        };
        c.send(json!({"type": "leave"})).await;
        let r = wait_for(&records, game).await.pop().unwrap();
        assert!(r.finished);
        assert_eq!(r.ranking.len(), 4);
        assert!(r.ranking.starts_with(&view.ranking));
        assert_eq!(r.winners, r.ranking[..1]);
        assert!(!r.players[0].left_early);
        wins += u32::from(view.phase != Phase::Over && r.winners == [0]);
    }
    assert!(wins > 0, "no game was won and left");
}
