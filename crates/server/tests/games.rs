//! Whole games over real sockets.

mod common;

use common::*;
use engine::{Phase, Seat};
use futures_util::future::join_all;
use serde_json::json;
use server::{
    Config,
    proto::{ErrorCode, PlayerKind, RoomInfo, ServerMsg},
};

#[tokio::test]
async fn online_game_and_rematch() {
    let s = start(fast()).await;
    let mut all = s.lobby(2, 2, &[]).await;
    assert_eq!((all[0].you, all[1].you), (Some(0), Some(2)));
    all[1].send(json!({"type": "start"})).await;
    assert_eq!(all[1].error().await, ErrorCode::NotHost);
    all[0].send(json!({"type": "start"})).await;

    let mut wins = [0, 0];
    for first in [0, 2, 0] {
        for c in &mut all {
            let view = c.view_where(|v| v.phase == Phase::Placing).await;
            assert_eq!(view.turn, first, "the first seat rotates");
            c.react_to(&view).await;
        }
        let (clients, views) = play_all(all).await;
        all = clients;
        assert_eq!(views[0].ranking.len(), 2);
        assert_eq!(views[0].ranking, views[1].ranking);
        let winner = views[0].ranking[0];
        assert_eq!(
            views[0]
                .seats
                .iter()
                .find(|s| s.seat == winner)
                .unwrap()
                .tokens,
            [56, 56]
        );

        wins[usize::from(winner == 2)] += 1;
        let counted = |r: &RoomInfo| [r.players[0].wins, r.players[1].wins] == wins;
        for c in &mut all {
            c.room_where(counted).await;
        }

        all[0].send(json!({"type": "rematch"})).await;
        let room = all[1].room_where(|r| r.players[0].wants_rematch).await;
        assert!(!room.players[1].wants_rematch);
        all[1].send(json!({"type": "rematch"})).await;
        for c in &mut all {
            let room = c.room_where(|r| !r.players[0].wants_rematch).await;
            assert_eq!(room.players[1].name, "P1");
            assert!(counted(&room), "a rematch keeps the wins");
        }
    }
}

/// Every frame of every game goes through ``leak::no_trap_in``.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn no_client_ever_sees_a_foreign_secret() {
    let s = start(fast()).await;
    let games = (0..24).map(|i| {
        let s = &s;
        async move {
            let (players, humans, bots): (u8, usize, &[&str]) = match i % 4 {
                0 => (2, 2, &[]),
                1 => (3, 2, &["hard"]),
                2 => (4, 4, &[]),
                _ => (4, 1, &["easy", "medium", "hard"]),
            };
            let mut all = s.lobby(players, humans, bots).await;
            all[0].send(json!({"type": "start"})).await;
            let (all, views) = play_all(all).await;
            assert_eq!(views[0].ranking.len(), usize::from(players));
            all.iter().map(|c| c.updates).sum::<usize>()
        }
    });
    let updates: usize = join_all(games).await.into_iter().sum();
    assert!(updates > 24 * 50, "only {updates} updates were checked");
}

#[tokio::test]
async fn local_game_with_a_bot() {
    let s = start(Config {
        place: ms(1),
        ..fast()
    })
    .await;
    let mut c = s.client().await;
    c.create("local", 3, &["medium"]).await;
    assert_eq!(c.you, None);
    let room = c.room.clone().unwrap();
    assert!(room.started);
    let names: Vec<_> = room.players[..2].iter().map(|p| p.name.as_str()).collect();
    assert_eq!(names, ["Host", "Second"]);
    assert_eq!(room.players[2].kind, PlayerKind::Bot);

    // The bot's seat and a missing seat are refused. A start changes nothing.
    let bot: Seat = room.players[2].seat;
    c.send(json!({"type": "start"})).await;
    c.send(json!({"type": "place", "seat": bot, "cell": 5}))
        .await;
    assert_eq!(c.error().await, ErrorCode::UnknownSeat);
    c.send(json!({"type": "roll"})).await;
    assert_eq!(c.error().await, ErrorCode::UnknownSeat);

    // Resuming gives the current state, and the play goes on from there.
    let (code, key) = (c.code(), c.key.clone());
    drop(c);
    let mut c = s.client().await;
    c.send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    c.joined().await;
    let mut updates = 0;
    loop {
        match c.recv().await {
            ServerMsg::Update { view, ms_left, .. } => {
                // Only the turns of people have a limit, not hiding a trap.
                let playing = matches!(view.phase, Phase::Rolling | Phase::Moving);
                assert_eq!(ms_left.is_some(), playing && view.turn != bot);
                updates += 1;
                if view.phase == Phase::Over {
                    break;
                }
                c.react_to(&view).await;
            }
            ServerMsg::Room { .. } => {}
            other => panic!("unexpected {other:?}"),
        }
    }
    assert!(updates > 50);
    c.send(json!({"type": "rematch"})).await;
    let view = c.view_where(|v| v.phase == Phase::Placing).await;
    assert_eq!(view.turn, 1);
    c.send(json!({"type": "leave"})).await;
    s.wait_rooms(0).await;
}

#[tokio::test]
async fn open_seats_become_bots_and_a_leaver_too() {
    let s = start(fast()).await;
    let mut all = s.lobby(4, 2, &["easy"]).await;
    all[0].send(json!({"type": "start"})).await;
    let room = all[1].room_where(|r| r.started).await;
    let kinds: Vec<_> = room.players.iter().map(|p| p.kind).collect();
    use PlayerKind::{Bot, Human};
    assert_eq!(kinds, [Human, Human, Bot, Bot]);

    all[0].send(json!({"type": "leave"})).await;
    while all[0].recv().await != ServerMsg::Left {}
    all[0].send(json!({"type": "roll"})).await;
    assert_eq!(all[0].error().await, ErrorCode::NotInRoom);
    let mut guest = all.pop().unwrap();
    let view = guest.play_out().await;
    assert_eq!(view.ranking.len(), 4);
    let room = guest.room.clone().unwrap();
    assert_eq!((room.players[0].kind, room.host), (Bot, 1));

    // Alone among bots, one vote is enough.
    guest.send(json!({"type": "rematch"})).await;
    guest.view_where(|v| v.phase == Phase::Placing).await;
}

#[tokio::test]
async fn wins_belong_to_the_person_and_bots_have_them_too() {
    let s = start(fast()).await;
    let mut all = s.lobby(3, 2, &["hard"]).await;
    all[0].send(json!({"type": "start"})).await;
    let mut wins = [0; 3];
    // Until both a human and the bot have won.
    while wins[0] + wins[1] == 0 || wins[2] == 0 {
        let (clients, views) = play_all(all).await;
        all = clients;
        wins[usize::from(views[0].ranking[0])] += 1;
        for c in &mut all {
            c.room_where(|r| r.players.iter().map(|p| p.wins).eq(wins))
                .await;
            c.send(json!({"type": "rematch"})).await;
        }
    }
    all[0].send(json!({"type": "leave"})).await;
    let room = all[1]
        .room_where(|r| r.players[0].kind == PlayerKind::Bot)
        .await;
    let now: Vec<_> = room.players.iter().map(|p| p.wins).collect();
    assert_eq!(now, [0, wins[1], wins[2]], "the new player starts at 0");
}
