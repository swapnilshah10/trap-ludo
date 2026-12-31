//! State shared by all connections: the room table, counters and settings.

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU64, AtomicUsize, Ordering},
    },
};

use accounts::Identity;
use axum::extract::ws::Utf8Bytes;
use rand::{Rng, seq::IndexedRandom};
use tokio::sync::{Notify, mpsc, watch};

use crate::{
    config::Config,
    proto::{ErrorCode, ServerMsg},
    room::{Cmd, NewRoom, Room},
    services::Services,
};

/// No I, L or O.
const CODE_LETTERS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ";

/// Close code for a socket whose seat was resumed on another socket.
pub const CLOSE_REPLACED: u16 = 4000;

pub enum Out {
    Text(Utf8Bytes),
    Close(u16, &'static str),
}

/// The sending side of one client socket.
#[derive(Clone)]
pub struct Conn {
    pub id: u64,
    pub tx: mpsc::Sender<Out>,
    pub kill: Arc<Notify>,
    /// From the cookies of the upgrade request. Never log it.
    pub identity: Arc<Identity>,
}

impl Conn {
    pub fn send(&self, msg: &ServerMsg) {
        match serde_json::to_string(msg) {
            Ok(json) => self.push(Out::Text(json.into())),
            Err(e) => tracing::error!(error = %e, "could not encode a message"),
        }
    }

    pub fn error(&self, code: ErrorCode) {
        self.send(&ServerMsg::Error { code });
    }

    /// Never waits: a client that does not keep up is disconnected.
    pub fn push(&self, out: Out) {
        if let Err(mpsc::error::TrySendError::Full(_)) = self.tx.try_send(out) {
            self.kill.notify_one();
        }
    }
}

/// A connection's way to talk to its room.
#[derive(Clone)]
pub struct Link {
    pub tx: mpsc::Sender<Cmd>,
}

pub struct Hub {
    pub cfg: Config,
    pub services: Services,
    pub shutdown: watch::Receiver<bool>,
    // Held only for single map operations, never across an await.
    rooms: Mutex<HashMap<String, Link>>,
    pub conns: AtomicUsize,
    next_conn: AtomicU64,
}

impl Hub {
    pub fn new(cfg: Config, services: Services, shutdown: watch::Receiver<bool>) -> Arc<Self> {
        Arc::new(Self {
            cfg,
            services,
            shutdown,
            rooms: Mutex::default(),
            conns: AtomicUsize::new(0),
            next_conn: AtomicU64::new(1),
        })
    }

    fn rooms(&self) -> MutexGuard<'_, HashMap<String, Link>> {
        self.rooms.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn room_count(&self) -> usize {
        self.rooms().len()
    }

    pub fn conn_count(&self) -> usize {
        self.conns.load(Ordering::Relaxed)
    }

    pub fn next_conn_id(&self) -> u64 {
        self.next_conn.fetch_add(1, Ordering::Relaxed)
    }

    pub fn find(&self, code: &str) -> Option<Link> {
        self.rooms().get(&code.trim().to_ascii_uppercase()).cloned()
    }

    pub fn remove(&self, code: &str) {
        self.rooms().remove(code);
    }

    /// Starts a room task with `conn` in its first seat.
    pub fn create(self: &Arc<Self>, conn: Conn, new: NewRoom) -> Result<Link, ErrorCode> {
        let (tx, rx) = mpsc::channel(256);
        let link = Link { tx };
        let code = {
            let mut rooms = self.rooms();
            if rooms.len() >= self.cfg.max_rooms {
                return Err(ErrorCode::ServerFull);
            }
            let code = loop {
                let code = random_code();
                if !rooms.contains_key(&code) {
                    break code;
                }
            };
            rooms.insert(code.clone(), link.clone());
            code
        };
        tokio::spawn(Room::new(self.clone(), code, rx, conn, new).run());
        Ok(link)
    }
}

fn random_code() -> String {
    let mut rng = rand::rng();
    (0..5)
        .map(|_| char::from(*CODE_LETTERS.choose(&mut rng).unwrap_or(&b'A')))
        .collect()
}

/// 128 random bits as hex. `rand::rng()` is a cryptographically secure generator.
pub fn random_key() -> String {
    format!("{:032x}", rand::rng().random::<u128>())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn slow_client_is_killed_and_never_waited_for() {
        let (tx, _rx) = mpsc::channel(2);
        let conn = Conn {
            id: 1,
            tx,
            kill: Arc::new(Notify::new()),
            identity: Arc::default(),
        };
        for _ in 0..3 {
            conn.send(&ServerMsg::Pong);
        }
        let killed = std::pin::pin!(conn.kill.notified());
        assert!(futures_util::poll!(killed).is_ready());
    }

    #[test]
    fn codes_and_keys_have_the_right_form() {
        for _ in 0..200 {
            let code = random_code();
            assert_eq!(code.len(), 5);
            assert!(code.bytes().all(|b| CODE_LETTERS.contains(&b)));
        }
        assert_eq!(random_key().len(), 32);
        assert_ne!(random_key(), random_key());
    }
}
