//! Changing seats in the lobby.

mod common;

use std::sync::{Arc, Mutex};

use accounts::{GameRecord, Identity};
use common::*;
use engine::{Options, Phase, Seat};
use serde_json::json;
use server::{
    Config, Services,
    proto::{ErrorCode, PlayerKind, RoomInfo, ServerMsg},
};

const TEAMS: Options = Options {
    length: engine::Length::Normal,
    teams: true,
    traps: engine::Traps::Classic,
    pieces: 2,
};

async fn swap(c: &mut Client, a: Seat, b: Seat) {
    c.send(json!({"type": "swap_seats", "a": a, "b": b})).await;
}

fn names(room: &RoomInfo) -> Vec<&str> {
    room.players.iter().map(|p| p.name.as_str()).collect()
}

/// A guest whose name and guest hash are `n`.
async fn guest(s: &Server, code: &str, n: u8) -> Client {
    let mut c = s.client_as(&n.to_string()).await;
    c.send(json!({"type": "join", "code": code, "name": n.to_string()}))
        .await;
    c.joined().await;
    c
}

/// Waits for the `room` message after a swap, whatever comes before it.
async fn room(c: &mut Client) -> RoomInfo {
    c.room_where(|_| true).await
}

#[tokio::test]
async fn friends_join_as_partners() {
    let s = start(fast()).await;
    let mut host = s.client().await;
    host.create_with("online", 4, &[], TEAMS).await;
    let code = host.code();
    // Seats are given relative to the host.
    for order in [[2, 1, 3], [3, 0, 2]] {
        let mut guests = Vec::new();
        for (n, seat) in order.into_iter().enumerate() {
            let c = guest(&s, &code, n as u8).await;
            assert_eq!(c.you, Some(seat));
            guests.push(c);
        }
        for c in &mut guests {
            c.send(json!({"type": "leave"})).await;
        }
        let empty = |r: &RoomInfo| {
            r.players
                .iter()
                .filter(|p| p.kind == PlayerKind::Open)
                .count()
        };
        host.room_where(|r| empty(r) < 2).await;
        host.room_where(|r| empty(r) == 3).await;
        if host.you == Some(0) {
            swap(&mut host, 0, 1).await;
            host.joined().await;
        }
    }
    // Without teams it is seat after seat.
    let mut host = s.client().await;
    host.create("online", 4, &[]).await;
    assert_eq!(guest(&s, &host.code(), 1).await.you, Some(1));
}

#[tokio::test]
async fn everything_follows_the_person() {
    let records = Arc::new(Mutex::new(Vec::<GameRecord>::new()));
    let kept = records.clone();
    let services = Services {
        identify: Arc::new(|headers| Identity {
            session_hash: None,
            guest_hash: headers
                .get("cookie")
                .and_then(|c| Some([c.to_str().ok()?.parse().ok()?; 32])),
        }),
        record: Arc::new(move |game| kept.lock().unwrap().push(game)),
        ..Services::none()
    };
    let s = start_with(fast(), services).await;
    let mut host = s.client_as("9").await;
    host.create("online", 4, &["easy"]).await;
    let code = host.code();
    let mut one = guest(&s, &code, 1).await;
    let mut two = guest(&s, &code, 2).await;
    host.say("from the host").await;
    one.say("from one").await;
    for c in [&mut host, &mut one, &mut two] {
        while c.chat.len() < 2 {
            c.recv().await;
        }
    }

    // The host changes places with guest one.
    let keys = [host.key.clone(), one.key.clone()];
    swap(&mut host, 0, 1).await;
    host.joined().await;
    one.joined().await;
    assert_eq!((host.you, one.you), (Some(1), Some(0)));
    assert_eq!([&host.key, &one.key], [&keys[0], &keys[1]]);
    for c in [&mut host, &mut one, &mut two] {
        let room = room(c).await;
        assert_eq!(
            (names(&room)[0], names(&room)[1], room.host),
            ("1", "Host", 1)
        );
        // The old lines belong to the same people.
        let lines: Vec<_> = c.chat.iter().map(|l| (l.seat, l.name.as_str())).collect();
        assert_eq!(lines, [(1, "Host"), (0, "1")]);
    }
    one.say("again").await;
    assert_eq!(two.chat_line().await.seat, 0);

    // Guest two changes places with the bot while disconnected.
    let key = two.key.clone();
    drop(two);
    host.room_where(|r| !r.players[2].connected).await;
    swap(&mut host, 3, 2).await;
    let seen = room(&mut host).await;
    assert_eq!(names(&seen)[3], "2");
    assert_eq!(seen.players[2].kind, PlayerKind::Bot);
    assert!(!seen.players[3].connected && seen.players[2].level.is_some());
    let mut two = s.client().await;
    two.resume(&code, &key).await;
    assert_eq!(two.you, Some(3));

    // Then a whole game, a win, a rematch and the records.
    host.send(json!({"type": "start"})).await;
    let (mut all, views) = play_all(vec![host, one, two]).await;
    let winner = views[0].winners[0];
    for c in &mut all {
        let room = c
            .room_where(|r| r.players.iter().any(|p| p.wins == 1))
            .await;
        assert_eq!(room.players[usize::from(winner)].wins, 1);
    }
    swap(&mut all[0], 0, 1).await;
    assert_eq!(all[0].error().await, ErrorCode::WrongPhase);
    let records = records.lock().unwrap();
    let who: Vec<_> = records[0]
        .players
        .iter()
        .map(|p| p.identity.as_ref().and_then(|i| Some(i.guest_hash?[0])))
        .collect();
    assert_eq!(who, [Some(1), Some(9), None, Some(2)]);
}

#[tokio::test]
async fn who_may_swap_what() {
    let s = start(fast()).await;
    let mut host = s.client().await;
    host.create("online", 4, &["hard"]).await;
    let code = host.code();
    let mut one = guest(&s, &code, 1).await;
    // Seats now: host, one, open, bot.
    for (a, b, code) in [
        (0, 1, ErrorCode::NotHost),
        (1, 3, ErrorCode::NotHost),
        (2, 3, ErrorCode::NotHost),
        (1, 1, ErrorCode::BadMessage),
        (1, 7, ErrorCode::UnknownSeat),
    ] {
        swap(&mut one, a, b).await;
        assert_eq!(one.error().await, code, "{a} {b}");
    }
    swap(&mut one, 2, 1).await;
    one.joined().await;
    assert_eq!(one.you, Some(2));
    // The host moves other seats: bot and open.
    swap(&mut host, 1, 3).await;
    let kinds = |r: &RoomInfo| r.players.iter().map(|p| p.kind).collect::<Vec<_>>();
    use PlayerKind::{Bot, Human, Open};
    host.room_where(|r| kinds(r) == [Human, Bot, Human, Open])
        .await;
    host.send(json!({"type": "start"})).await;
    let room = host.room_where(|r| r.started).await;
    let bots = (names(&room)[1], names(&room)[3]);
    assert_ne!(bots.0, bots.1, "two bots with the same name");
    host.view_where(|v| v.phase == Phase::Placing).await;
    swap(&mut one, 2, 3).await;
    assert_eq!(one.error().await, ErrorCode::WrongPhase);
    // Not in a local room.
    let mut c = s.client().await;
    c.create("local", 2, &[]).await;
    swap(&mut c, 0, 2).await;
    assert_eq!(c.error().await, ErrorCode::WrongPhase);
}

#[tokio::test]
async fn a_disconnected_host_who_was_moved_is_still_replaced() {
    let s = start(Config {
        disconnect_grace: ms(100),
        ..fast()
    })
    .await;
    let mut host = s.client().await;
    host.create("online", 3, &[]).await;
    let (code, key) = (host.code(), host.key.clone());
    let mut one = guest(&s, &code, 1).await;
    host.room_where(|r| r.players[1].name == "1").await;
    swap(&mut host, 0, 2).await;
    host.joined().await;
    drop(host);
    one.room_where(|r| r.host == 2 && !r.players[2].connected)
        .await;
    one.room_where(|r| r.host == 1).await;
    // The new host can move the old one, who comes back to the new seat.
    swap(&mut one, 2, 0).await;
    room(&mut one).await;
    let mut host = s.client().await;
    host.resume(&code, &key).await;
    assert_eq!((host.you, host.room.as_ref().unwrap().host), (Some(0), 1));
    host.send(json!({"type": "ping"})).await;
    while host.recv().await != ServerMsg::Pong {}
}
