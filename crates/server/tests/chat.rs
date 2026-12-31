//! Chat in online rooms.

mod common;

use common::*;
use engine::Phase;
use futures_util::SinkExt;
use serde_json::json;
use server::{
    Config,
    proto::{CHAT_KEEP, CHAT_MAX, ErrorCode, ServerMsg},
};
use tokio_tungstenite::tungstenite::Message;

fn no_limit() -> Config {
    Config {
        chat_per_sec: 1_000_000,
        chat_burst: 1_000_000,
        ..fast()
    }
}

#[tokio::test]
async fn everyone_gets_chat_in_every_phase() {
    let s = start(no_limit()).await;
    let mut all = s.lobby(3, 2, &["easy"]).await;
    all[1].say("  hello 👨‍👩‍👧‍👦\n").await;
    for c in &mut all {
        let line = c.chat_line().await;
        assert_eq!((line.id, line.seat, line.name.as_str()), (1, 1, "P1"));
        assert_eq!(line.text, "hello 👨‍👩‍👧‍👦");
    }
    all[0].send(json!({"type": "start"})).await;
    for c in &mut all {
        c.view_where(|v| v.phase == Phase::Placing).await;
    }
    all[0].say("in the game").await;
    for c in &mut all {
        assert_eq!(c.chat_line().await.id, 2);
    }
}

#[tokio::test]
async fn the_log_comes_after_joined() {
    let s = start(no_limit()).await;
    let mut all = s.lobby(3, 1, &[]).await;
    assert!(all[0].chat.is_empty());
    let sent = CHAT_KEEP + 3;
    for i in 1..=sent {
        all[0].say(&format!("line {i}")).await;
        assert_eq!(all[0].chat_line().await.id, i as u64);
    }
    let (code, key) = (all[0].code(), all[0].key.clone());

    let mut guest = s.client().await;
    guest
        .send(json!({"type": "join", "code": code, "name": "G"}))
        .await;
    guest.joined().await;
    let ids: Vec<u64> = guest.chat.iter().map(|l| l.id).collect();
    let expected: Vec<u64> = (4..=sent as u64).collect();
    assert_eq!(ids, expected);

    // A line keeps its name after the writer has left.
    guest.say("bye").await;
    all[0].chat_line().await;
    guest.send(json!({"type": "leave"})).await;
    let mut back = s.client().await;
    back.send(json!({"type": "resume", "code": code, "key": key}))
        .await;
    back.joined().await;
    let last = back.chat.last().unwrap();
    assert_eq!((last.name.as_str(), last.text.as_str()), ("G", "bye"));
}

#[tokio::test]
async fn limits() {
    let s = start(Config {
        chat_per_sec: 2,
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    let c = &mut all[0];
    // Refused texts do not use up the allowance.
    for bad in ["", " \n\t ", "\u{200b}\u{202e}", &"x".repeat(CHAT_MAX + 1)] {
        c.say(bad).await;
        assert_eq!(c.error().await, ErrorCode::BadMessage, "{bad:?}");
    }
    for _ in 0..6 {
        c.say("hi").await;
    }
    for _ in 0..5 {
        c.chat_line().await;
    }
    assert_eq!(c.error().await, ErrorCode::RateLimited);
    // Each seat has its own allowance, and it fills up again.
    all[1].say("me too").await;
    assert_eq!(all[0].chat_line().await.seat, 2);
    tokio::time::sleep(ms(550)).await;
    all[0].say("again").await;
    assert_eq!(all[0].chat_line().await.text, "again");
}

#[tokio::test]
async fn unusual_unicode() {
    let s = start(no_limit()).await;
    let mut all = s.lobby(2, 2, &[]).await;
    let c = &mut all[0];
    // The longest text fits the 2 KB limit, also with every emoji escaped.
    let emoji = "😀".repeat(CHAT_MAX);
    let escaped = r"\ud83d\ude00".repeat(CHAT_MAX);
    let frame = format!(r#"{{"type":"chat","text":"{escaped}"}}"#);
    assert!(frame.len() < Config::default().max_message_bytes);
    c.ws.send(Message::text(frame)).await.unwrap();
    assert_eq!(c.chat_line().await.text, emoji);
    c.say(&format!("{emoji}😀")).await;
    assert_eq!(c.error().await, ErrorCode::BadMessage);

    let zalgo = format!("a{}", "\u{301}\u{489}".repeat(40));
    for (raw, clean) in [
        ("\u{202e}abc\u{2066}d\u{0}", "abcd"),
        ("one\r\ntwo\u{2029}three", "one two three"),
        ("👍🏽🇮🇳🏳️‍🌈", "👍🏽🇮🇳🏳️‍🌈"),
        ("नमस्ते", "नमस्ते"),
        (zalgo.as_str(), "a\u{301}\u{489}\u{301}\u{489}"),
        ("<img src=x>", "<img src=x>"),
    ] {
        c.say(raw).await;
        assert_eq!(c.chat_line().await.text, clean);
    }
    // Half of a surrogate pair is not valid JSON text.
    c.ws.send(Message::text(r#"{"type":"chat","text":"\ud83d"}"#))
        .await
        .unwrap();
    assert_eq!(c.error().await, ErrorCode::BadMessage);
}

#[tokio::test]
async fn no_chat_in_local_rooms() {
    let s = start(fast()).await;
    let mut c = s.client().await;
    c.create("local", 2, &[]).await;
    // The next message is the game state: no chat_log.
    assert!(matches!(c.recv().await, ServerMsg::Update { .. }));
    c.say("hi").await;
    assert_eq!(c.error().await, ErrorCode::BadMessage);
}

#[tokio::test]
async fn chat_does_not_end_autopilot() {
    let s = start(Config {
        turn: ms(40),
        place: ms(40),
        bot_roll_delay: ms(20),
        bot_move_delay: ms(20),
        ..fast()
    })
    .await;
    let mut all = s.lobby(2, 2, &[]).await;
    all[0].send(json!({"type": "start"})).await;
    all[0].room_where(|r| r.players[0].autopilot).await;
    all[0].say("I am only watching").await;
    all[0].chat_line().await;
    let end = all[0].view_where(|v| v.phase == Phase::Over).await;
    assert_eq!(end.ranking.len(), 2);
    assert!(all[0].room.as_ref().unwrap().players[0].autopilot);
    // Also on the results screen.
    all[1].say("gg").await;
    assert_eq!(all[0].chat_line().await.text, "gg");
}
