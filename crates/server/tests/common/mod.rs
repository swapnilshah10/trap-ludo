//! A server on a free port and a scripted client. The client checks on every
//! frame that no foreign secret is in it.
#![allow(dead_code)]

use std::{net::SocketAddr, time::Duration};

use engine::{Event, GameView, Options, Phase, Seat, Traps};
use futures_util::{SinkExt, StreamExt};
use rand::{Rng, seq::IndexedRandom};
use serde_json::{Value, json};
use server::{
    Config, Services,
    proto::{ChatLine, ErrorCode, RoomInfo, RoomMode, ServerMsg},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::oneshot,
    task::JoinHandle,
    time::timeout,
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async,
    tungstenite::{Message, client::IntoClientRequest},
};

const PATIENCE: Duration = Duration::from_secs(10);

pub fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}

/// No delays, no rate limit, and timers that never fire within a test.
pub fn fast() -> Config {
    Config {
        bot_roll_delay: ms(0),
        bot_move_delay: ms(0),
        bot_place_delay: ms(0),
        anim_percent: 0,
        msgs_per_sec: 1_000_000,
        msg_burst: 1_000_000,
        send_queue: 10_000,
        ..Config::default()
    }
}

pub struct Server {
    pub addr: SocketAddr,
    pub stop: Option<oneshot::Sender<()>>,
    pub task: JoinHandle<std::io::Result<()>>,
}

pub async fn start(cfg: Config) -> Server {
    start_with(cfg, Services::none()).await
}

pub async fn start_with(cfg: Config, services: Services) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let (stop, stopped) = oneshot::channel::<()>();
    let task = tokio::spawn(server::serve(listener, cfg, services, async {
        let _ = stopped.await;
    }));
    Server {
        addr,
        stop: Some(stop),
        task,
    }
}

impl Server {
    pub async fn client(&self) -> Client {
        self.client_as("").await
    }

    /// A client whose upgrade request has this `Cookie` header.
    pub async fn client_as(&self, cookie: &str) -> Client {
        let url = format!("ws://{}/ws", self.addr);
        let mut req = url.into_client_request().unwrap();
        if !cookie.is_empty() {
            req.headers_mut().insert("cookie", cookie.parse().unwrap());
        }
        let (ws, _) = connect_async(req).await.unwrap();
        Client {
            ws,
            you: None,
            key: String::new(),
            room: None,
            seq: None,
            placed: Vec::new(),
            updates: 0,
            chat: Vec::new(),
        }
    }

    /// Status line and headers in lower case, then the body.
    pub async fn get(&self, path: &str, header: &str) -> (String, Vec<u8>) {
        let mut tcp = TcpStream::connect(self.addr).await.unwrap();
        let req = format!("GET {path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n{header}\r\n");
        tcp.write_all(req.as_bytes()).await.unwrap();
        let mut raw = Vec::new();
        tcp.read_to_end(&mut raw).await.unwrap();
        let split = raw.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let head = String::from_utf8_lossy(&raw[..split]).to_lowercase();
        (head, raw[split + 4..].to_vec())
    }

    pub async fn health(&self) -> Value {
        let (_, body) = self.get("/healthz", "").await;
        serde_json::from_slice(&body).unwrap()
    }

    /// Waits until `/healthz` shows this many rooms.
    pub async fn wait_rooms(&self, rooms: u64) {
        for _ in 0..500 {
            if self.health().await["rooms"] == rooms {
                return;
            }
            tokio::time::sleep(ms(10)).await;
        }
        panic!("room count never became {rooms}");
    }

    /// An online room with `humans` clients. The first one is the host.
    pub async fn lobby(&self, players: u8, humans: usize, bots: &[&str]) -> Vec<Client> {
        let mut host = self.client().await;
        host.create("online", players, bots).await;
        let code = host.code();
        let mut all = vec![host];
        for i in 1..humans {
            let mut guest = self.client().await;
            guest
                .send(json!({"type": "join", "code": code, "name": format!("P{i}")}))
                .await;
            guest.joined().await;
            all.push(guest);
        }
        all
    }
}

pub struct Client {
    pub ws: WebSocketStream<MaybeTlsStream<TcpStream>>,
    pub you: Option<Seat>,
    pub key: String,
    pub room: Option<RoomInfo>,
    seq: Option<u64>,
    /// Seats for which this client has sent markers in the current game.
    placed: Vec<Seat>,
    pub updates: usize,
    pub chat: Vec<ChatLine>,
}

impl Client {
    pub fn code(&self) -> String {
        self.room.as_ref().unwrap().code.clone()
    }

    pub async fn send(&mut self, msg: Value) {
        self.ws.send(Message::text(msg.to_string())).await.unwrap();
    }

    pub async fn create(&mut self, mode: &str, players: u8, bots: &[&str]) {
        self.send(json!({
            "type": "create", "mode": mode, "players": players, "name": "Host",
            "names": ["Host", "Second"], "bots": bots,
        }))
        .await;
        self.joined().await;
    }

    pub async fn create_with(&mut self, mode: &str, players: u8, bots: &[&str], options: Options) {
        self.send(json!({
            "type": "create", "mode": mode, "players": players, "name": "Host",
            "bots": bots, "options": options,
        }))
        .await;
        self.joined().await;
    }

    pub async fn join(&mut self, code: &str) {
        self.send(json!({"type": "join", "code": code, "name": "Guest"}))
            .await;
        self.joined().await;
    }

    pub async fn resume(&mut self, code: &str, key: &str) {
        self.send(json!({"type": "resume", "code": code, "key": key}))
            .await;
        self.joined().await;
    }

    pub async fn raw(&mut self) -> Option<Message> {
        timeout(PATIENCE, self.ws.next())
            .await
            .expect("no message in time")
            .and_then(Result::ok)
    }

    /// Next message, or `None` when the socket is closed.
    pub async fn try_recv(&mut self) -> Option<ServerMsg> {
        loop {
            match self.raw().await? {
                Message::Text(text) => return Some(self.check(&text)),
                Message::Close(_) => return None,
                _ => {}
            }
        }
    }

    pub async fn recv(&mut self) -> ServerMsg {
        self.try_recv().await.expect("socket closed")
    }

    fn check(&mut self, text: &str) -> ServerMsg {
        let raw: Value = serde_json::from_str(text).unwrap();
        let msg: ServerMsg = serde_json::from_str(text).unwrap();
        match &msg {
            ServerMsg::Joined { room, you, key } => {
                self.you = *you;
                self.key.clone_from(key);
                self.room = Some(room.clone());
                self.seq = None;
            }
            ServerMsg::Room { room } => self.room = Some(room.clone()),
            ServerMsg::Chat { line } => self.chat.push(line.clone()),
            ServerMsg::ChatLog { lines } => self.chat.clone_from(lines),
            ServerMsg::Update { seq, view, .. } => {
                if let Some(last) = self.seq {
                    assert_eq!(*seq, last + 1, "gap in seq");
                }
                self.seq = Some(*seq);
                self.updates += 1;
                if view.phase == Phase::Over {
                    self.placed.clear();
                }
                self.check_secrets(&raw, view);
            }
            _ => {}
        }
        // Keys are only in the holder's own `joined`.
        assert!(matches!(msg, ServerMsg::Joined { .. }) || !text.contains("\"key\""));
        msg
    }

    fn check_secrets(&self, raw: &Value, view: &GameView) {
        let markers = raw["view"]["markers"].as_array().unwrap();
        for m in markers {
            // Partners share their secrets. On a daily board nobody knows any.
            let own = !self.room.as_ref().is_some_and(|r| r.daily.is_some())
                && self.you.is_some_and(|you| {
                    m["owner"] == you || view.options.teams && m["owner"] == (you + 2) % 4
                });
            assert_eq!(!m["kind"].is_null(), m["real"] == true, "kind of {m}");
            assert_eq!(
                own,
                !m["real"].is_null(),
                "seat {:?} got marker {m}",
                self.you
            );
            assert!(
                own || view.phase != Phase::Placing,
                "foreign marker while placing"
            );
        }
        // `real` appears nowhere else in the frame, for example in an event.
        let count = raw.to_string().matches("\"real\"").count();
        assert_eq!(count, markers.len());
    }

    pub async fn joined(&mut self) {
        match self.recv().await {
            ServerMsg::Joined { .. } => {}
            other => panic!("expected joined, got {other:?}"),
        }
        if self.room.as_ref().unwrap().mode == RoomMode::Online {
            let next = self.recv().await;
            assert!(matches!(next, ServerMsg::ChatLog { .. }), "{next:?}");
        }
    }

    pub async fn error(&mut self) -> ErrorCode {
        loop {
            match self.recv().await {
                ServerMsg::Error { code } => return code,
                ServerMsg::Room { .. } | ServerMsg::Update { .. } | ServerMsg::Chat { .. } => {}
                other => panic!("expected an error, got {other:?}"),
            }
        }
    }

    /// Skips messages until a room message fits.
    pub async fn room_where(&mut self, fits: impl Fn(&RoomInfo) -> bool) -> RoomInfo {
        loop {
            if let ServerMsg::Room { room } = self.recv().await
                && fits(&room)
            {
                return room;
            }
        }
    }

    pub async fn say(&mut self, text: &str) {
        self.send(json!({"type": "chat", "text": text})).await;
    }

    /// Skips messages until a chat line comes.
    pub async fn chat_line(&mut self) -> ChatLine {
        loop {
            if let ServerMsg::Chat { line } = self.recv().await {
                return line;
            }
        }
    }

    /// Skips messages until an update fits.
    pub async fn view_where(&mut self, fits: impl Fn(&GameView) -> bool) -> GameView {
        loop {
            if let ServerMsg::Update { view, .. } = self.recv().await
                && fits(&view)
            {
                return view;
            }
        }
    }

    async fn place(&mut self, seat: Seat, view: &GameView) {
        let (cells, real) = {
            let mut rng = rand::rng();
            let picked = view.layout.placeable.choose_multiple(&mut rng, 3);
            let cells: Vec<u8> = picked.copied().collect();
            (cells, rng.random_range(0..3))
        };
        let mut msg = json!({"type": "place", "seat": seat, "cells": cells, "real": real});
        if view.options.traps == Traps::Mixed {
            let kinds = ["home", "freeze", "swap", "steal"];
            msg["trap"] = json!(kinds[rand::rng().random_range(0..4)]);
        }
        self.send(msg).await;
        self.placed.push(seat);
    }

    /// Does what the view asks of the seats this client plays.
    pub async fn react_to(&mut self, view: &GameView) {
        let mine: Vec<Seat> = match self.you {
            Some(you) => vec![you],
            None => {
                let players = &self.room.as_ref().unwrap().players;
                players
                    .iter()
                    .filter(|p| p.level.is_none())
                    .map(|p| p.seat)
                    .collect()
            }
        };
        match view.phase {
            Phase::Placing => {
                let next = mine.iter().copied().find(|s| !self.placed.contains(s));
                if let Some(seat) = next {
                    self.place(seat, view).await;
                }
            }
            _ if !mine.contains(&view.turn) => {}
            Phase::Rolling => self.send(json!({"type": "roll", "seat": view.turn})).await,
            Phase::Moving => {
                let mv = *view.legal.choose(&mut rand::rng()).unwrap();
                self.send(json!({
                    "type": "move", "seat": view.turn, "token": mv.token, "die": mv.die,
                }))
                .await;
            }
            Phase::Over => {}
        }
    }

    /// Plays until the game is over. Any error from the server fails the test.
    pub async fn play_out(&mut self) -> GameView {
        loop {
            match self.recv().await {
                // The same state as before, to which this client has reacted.
                ServerMsg::Update { events, .. } if events == [Event::TimeUp] => {}
                ServerMsg::Update { view, .. } => {
                    if view.phase == Phase::Over {
                        return view;
                    }
                    self.react_to(&view).await;
                }
                ServerMsg::Room { .. } | ServerMsg::Chat { .. } => {}
                other => panic!("unexpected {other:?}"),
            }
        }
    }
}

/// All clients play at the same time. Returns the final views.
pub async fn play_all(clients: Vec<Client>) -> (Vec<Client>, Vec<GameView>) {
    let games = clients.into_iter().map(|mut c| async move {
        let view = c.play_out().await;
        (c, view)
    });
    futures_util::future::join_all(games)
        .await
        .into_iter()
        .unzip()
}
