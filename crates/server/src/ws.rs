//! One client socket: limits, parsing and routing to the room task.

use std::{
    sync::{Arc, atomic::Ordering},
    time::{Duration, SystemTime},
};

use accounts::{DailyStatus, Identity, daily_number};
use axum::{
    extract::{
        State, WebSocketUpgrade,
        ws::{CloseFrame, Message, WebSocket},
    },
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use futures_util::{
    SinkExt, StreamExt,
    stream::{SplitSink, SplitStream},
};
use tokio::{
    sync::{Notify, mpsc, oneshot},
    time::{Instant, interval, sleep, timeout},
};

use crate::{
    hub::{Conn, DailyStep, Hub, Link, Out},
    limit::Bucket,
    proto::{ClientMsg, ErrorCode, ServerMsg},
    room::{Cmd, NewRoom, Reply},
};

/// A client that keeps sending after this many refused messages in a row is cut off.
const MAX_REFUSED: u32 = 100;
/// Searches for a daily run, per second and at once. They may ask the database.
const DAILY_PER_SEC: u32 = 1;
const DAILY_BURST: u32 = 5;

type Close = (u16, &'static str);

pub async fn upgrade(
    State(hub): State<Arc<Hub>>,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if !origin_allowed(hub.cfg.allowed_origins.as_deref(), &headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let identity = (hub.services.identify)(&headers);
    let max = hub.cfg.max_message_bytes;
    // The default read buffer is 128 KB for every socket.
    ws.read_buffer_size(4096)
        .max_message_size(max)
        .max_frame_size(max)
        .on_upgrade(move |socket| serve_socket(hub, socket, identity))
}

/// Browsers always send `Origin`. A client without one is not a browser, so
/// there is no other site to protect the user from.
fn origin_allowed(allowed: Option<&[String]>, headers: &HeaderMap) -> bool {
    let Some(origin) = headers.get(header::ORIGIN) else {
        return true;
    };
    let Ok(origin) = origin.to_str().map(str::to_ascii_lowercase) else {
        return false;
    };
    if let Some(allowed) = allowed {
        return allowed.contains(&origin);
    }
    let Some((_, authority)) = origin.split_once("://") else {
        return false;
    };
    let name = host_name(authority);
    let own = headers.get(header::HOST).and_then(|h| h.to_str().ok());
    matches!(name, "localhost" | "127.0.0.1" | "[::1]")
        || own.is_some_and(|h| host_name(h).eq_ignore_ascii_case(name))
}

/// Host without the port.
fn host_name(authority: &str) -> &str {
    match authority.rsplit_once(':') {
        Some((host, port)) if port.bytes().all(|b| b.is_ascii_digit()) => host,
        _ => authority,
    }
}

struct ConnCount(Arc<Hub>);

impl Drop for ConnCount {
    fn drop(&mut self) {
        self.0.conns.fetch_sub(1, Ordering::Relaxed);
    }
}

async fn serve_socket(hub: Arc<Hub>, socket: WebSocket, identity: Identity) {
    let count = hub.conns.fetch_add(1, Ordering::Relaxed);
    let _count = ConnCount(hub.clone());
    let (mut sink, mut stream) = socket.split();
    let (tx, mut rx) = mpsc::channel(hub.cfg.send_queue);
    let conn = Conn {
        id: hub.next_conn_id(),
        tx,
        kill: Arc::new(Notify::new()),
        identity: Arc::new(identity),
    };

    let close = if count >= hub.cfg.max_conns {
        conn.error(ErrorCode::ServerFull);
        (1013, "server full")
    } else {
        let mut session = Session {
            hub: hub.clone(),
            conn: conn.clone(),
            room: None,
            joining: None,
            daily_limit: Bucket::new(DAILY_PER_SEC, DAILY_BURST),
        };
        let mut shutdown = hub.shutdown.clone();
        let close = tokio::select! {
            close = session.read(&mut stream) => close,
            close = write(&mut sink, &mut rx, hub.cfg.ping_every) => close,
            () = conn.kill.notified() => (1008, "too slow"),
            _ = shutdown.wait_for(|stop| *stop) => (1001, "server restart"),
        };
        session.disconnect().await;
        close
    };

    // Best effort: flush what is queued, then say why the socket closes.
    let _ = timeout(Duration::from_secs(1), async {
        while let Ok(Out::Text(text)) = rx.try_recv() {
            sink.send(Message::Text(text)).await?;
        }
        let (code, reason) = close;
        sink.send(Message::Close(Some(CloseFrame {
            code,
            reason: reason.into(),
        })))
        .await
    })
    .await;
}

async fn write(
    sink: &mut SplitSink<WebSocket, Message>,
    rx: &mut mpsc::Receiver<Out>,
    ping_every: Duration,
) -> Close {
    let mut ping = interval(ping_every);
    loop {
        let message = tokio::select! {
            out = rx.recv() => match out {
                Some(Out::Text(text)) => Message::Text(text),
                Some(Out::Close(code, reason)) => return (code, reason),
                None => return (1000, ""),
            },
            _ = ping.tick() => Message::Ping(Default::default()),
        };
        if sink.send(message).await.is_err() {
            return (1000, "");
        }
    }
}

struct Session {
    hub: Arc<Hub>,
    conn: Conn,
    room: Option<Link>,
    /// Set while a join is under way. `read` can be cancelled at that moment,
    /// and the room must still hear about the disconnect.
    joining: Option<Link>,
    daily_limit: Bucket,
}

impl Session {
    async fn read(&mut self, stream: &mut SplitStream<WebSocket>) -> Close {
        let mut gate = Gate::new(self.hub.cfg.msgs_per_sec, self.hub.cfg.msg_burst);
        let silent_after = self.hub.cfg.silent_after;
        loop {
            let message = match timeout(silent_after, stream.next()).await {
                Err(_) => return (1001, "silent"),
                Ok(None) => return (1000, ""),
                // Oversized or broken frames end here too.
                Ok(Some(Err(_))) => return (1009, "bad frame"),
                Ok(Some(Ok(message))) => message,
            };
            if matches!(message, Message::Close(_)) {
                return (1000, "");
            }
            match gate.take(Instant::now()) {
                Take::Ok => {}
                Take::Refused { tell } => {
                    if tell {
                        self.conn.error(ErrorCode::RateLimited);
                    }
                    if gate.refused > MAX_REFUSED {
                        return (1008, "flooding");
                    }
                    continue;
                }
            }
            match message {
                Message::Text(text) => match serde_json::from_str(&text) {
                    Ok(msg) => {
                        if let Err(code) = self.on_msg(msg).await {
                            self.conn.error(code);
                        }
                    }
                    Err(_) => self.conn.error(ErrorCode::BadMessage),
                },
                Message::Binary(_) => self.conn.error(ErrorCode::BadMessage),
                Message::Ping(_) | Message::Pong(_) | Message::Close(_) => {}
            }
        }
    }

    async fn on_msg(&mut self, msg: ClientMsg) -> Result<(), ErrorCode> {
        match msg {
            ClientMsg::Ping => {
                self.conn.send(&ServerMsg::Pong);
                Ok(())
            }
            ClientMsg::Create {
                mode,
                players,
                name,
                names,
                bots,
                options,
                seats,
            } => {
                let new = NewRoom::parse(
                    mode,
                    players,
                    &name,
                    &names.unwrap_or_default(),
                    bots,
                    options.unwrap_or_default(),
                )?
                .with_seats(seats)?;
                let link = self.hub.create(self.conn.clone(), new)?;
                self.switch_to(link).await;
                Ok(())
            }
            ClientMsg::Join { code, name } => {
                let conn = self.conn.clone();
                self.enter(&code, |reply| Cmd::Join { conn, name, reply })
                    .await
            }
            ClientMsg::Daily { name } => self.daily(&name).await,
            ClientMsg::Resume { code, key } => {
                if self.hub.find(&code).is_none()
                    && self.daily_limit.take(Instant::now())
                    && let Some(link) = self.hub.reopen(&self.conn, &code, &key)
                {
                    self.switch_to(link).await;
                    return Ok(());
                }
                let conn = self.conn.clone();
                self.enter(&code, |reply| Cmd::Resume { conn, key, reply })
                    .await
            }
            msg => {
                let leaving = matches!(msg, ClientMsg::Leave);
                let link = self.room.clone().ok_or(ErrorCode::NotInRoom)?;
                let sent = link
                    .tx
                    .send(Cmd::Msg {
                        conn_id: self.conn.id,
                        msg,
                    })
                    .await;
                if leaving || sent.is_err() {
                    self.room = None;
                }
                sent.map_err(|_| ErrorCode::NotInRoom)
            }
        }
    }

    async fn daily(&mut self, name: &str) -> Result<(), ErrorCode> {
        if !self.daily_limit.take(Instant::now()) {
            return Err(ErrorCode::RateLimited);
        }
        let number = daily_number(SystemTime::now());
        let mut asked = false;
        for _ in 0..50 {
            match self.hub.daily(&self.conn, name, number, asked)? {
                DailyStep::Opened(link) => {
                    self.switch_to(link).await;
                    return Ok(());
                }
                DailyStep::Enter { code, key } => {
                    let conn = self.conn.clone();
                    let cmd = |reply| Cmd::Resume { conn, key, reply };
                    match self.enter(&code, cmd).await {
                        // The room is closing right now. Its run comes back in a moment.
                        Err(ErrorCode::RoomNotFound) => sleep(Duration::from_millis(10)).await,
                        result => return result,
                    }
                }
                DailyStep::Ask => {
                    let who = self.conn.identity.clone();
                    if let DailyStatus::Played { .. } = self.hub.ask_daily(&who, number).await {
                        let max = self.hub.cfg.max_daily_runs;
                        self.hub.runs.mark_played(&who, number, max);
                        return Err(ErrorCode::AlreadyPlayed);
                    }
                    asked = true;
                }
            }
        }
        Err(ErrorCode::RoomNotFound)
    }

    async fn enter(&mut self, code: &str, cmd: impl FnOnce(Reply) -> Cmd) -> Result<(), ErrorCode> {
        let link = self.hub.find(code).ok_or(ErrorCode::RoomNotFound)?;
        let (reply, answer) = oneshot::channel();
        self.joining = Some(link.clone());
        let sent = link.tx.send(cmd(reply)).await.is_ok();
        // A closed channel means that the room ended in the meantime.
        let result = if sent { answer.await.ok() } else { None };
        let result = result.unwrap_or(Err(ErrorCode::RoomNotFound));
        if result.is_ok() {
            self.switch_to(link).await;
        }
        self.joining = None;
        result
    }

    async fn switch_to(&mut self, link: Link) {
        let old = self.room.replace(link.clone());
        if let Some(old) = old.filter(|old| !old.tx.same_channel(&link.tx)) {
            let _ = old
                .tx
                .send(Cmd::Quit {
                    conn_id: self.conn.id,
                })
                .await;
        }
    }

    async fn disconnect(&mut self) {
        for link in [self.room.take(), self.joining.take()]
            .into_iter()
            .flatten()
        {
            let _ = link
                .tx
                .send(Cmd::Disconnected {
                    conn_id: self.conn.id,
                })
                .await;
        }
    }
}

/// The limit on incoming messages of one socket.
struct Gate {
    bucket: Bucket,
    /// Refused in a row.
    refused: u32,
    told: Option<Instant>,
}

enum Take {
    Ok,
    /// `tell`: at most one error per second, so a flood is not echoed.
    Refused {
        tell: bool,
    },
}

impl Gate {
    fn new(per_sec: u32, burst: u32) -> Self {
        Self {
            bucket: Bucket::new(per_sec, burst),
            refused: 0,
            told: None,
        }
    }

    fn take(&mut self, now: Instant) -> Take {
        if self.bucket.take(now) {
            self.refused = 0;
            return Take::Ok;
        }
        self.refused += 1;
        let tell = self.told.is_none_or(|t| now - t >= Duration::from_secs(1));
        if tell {
            self.told = Some(now);
        }
        Take::Refused { tell }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(origin: &str) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert(header::HOST, "game.example:443".parse().unwrap());
        h.insert(header::ORIGIN, origin.parse().unwrap());
        h
    }

    #[test]
    fn origins() {
        let ok = |o: &str| origin_allowed(None, &headers(o));
        assert!(ok("http://localhost:5173"));
        assert!(ok("http://[::1]:5173"));
        assert!(ok("https://game.example"));
        assert!(!ok("https://evil.example"));
        assert!(!ok("https://localhost.evil.example"));
        assert!(!ok("null"));
        assert!(origin_allowed(None, &HeaderMap::new()));

        let list = ["https://a.example".to_owned()];
        assert!(origin_allowed(Some(&list), &headers("https://A.example")));
        assert!(!origin_allowed(
            Some(&list),
            &headers("https://game.example")
        ));
    }

    #[test]
    fn gate_refuses_and_refills() {
        let mut b = Gate::new(10, 2);
        let t = Instant::now();
        assert!(matches!(b.take(t), Take::Ok));
        assert!(matches!(b.take(t), Take::Ok));
        assert!(matches!(b.take(t), Take::Refused { tell: true }));
        assert!(matches!(b.take(t), Take::Refused { tell: false }));
        assert!(matches!(b.take(t + Duration::from_millis(150)), Take::Ok));
    }
}
