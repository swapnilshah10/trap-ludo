//! State shared by all connections: the room table, counters and settings.

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU64, AtomicUsize, Ordering},
    },
    time::SystemTime,
};

use accounts::{DailyRun, DailyStatus, Identity};
use axum::extract::ws::Utf8Bytes;
use engine::Daily;
use rand::{Rng, seq::IndexedRandom};
use tokio::{
    sync::{Notify, Semaphore, mpsc, watch},
    time::timeout,
};

use crate::{
    config::Config,
    proto::{ErrorCode, ServerMsg},
    room::{Cmd, NewRoom, Room},
    runs::{Found, Opening, RunId, Runs},
    services::Services,
    text::clean_name,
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
    daily: bool,
}

/// Questions about daily runs that may wait for the database at once.
const MAX_ASKING: usize = 16;

/// The next step for someone who wants to play the daily board.
pub enum DailyStep {
    /// Resume this room.
    Enter {
        code: String,
        key: String,
    },
    Opened(Link),
    /// Not known here. Ask the database, then try again.
    Ask,
}

pub struct Hub {
    pub cfg: Config,
    pub services: Services,
    pub shutdown: watch::Receiver<bool>,
    // Held only for single map operations, never across an await.
    rooms: Mutex<HashMap<String, Link>>,
    pub runs: Runs,
    asking: Arc<Semaphore>,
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
            runs: Runs::default(),
            asking: Arc::new(Semaphore::new(MAX_ASKING)),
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
        self.open(conn, new, None).map(|(_, link)| link)
    }

    /// Uses the wanted code if it is free.
    fn open(
        self: &Arc<Self>,
        conn: Conn,
        new: NewRoom,
        wanted: Option<String>,
    ) -> Result<(String, Link), ErrorCode> {
        let (tx, rx) = mpsc::channel(256);
        let daily = new.is_daily();
        let link = Link { tx, daily };
        let max = if daily {
            self.cfg.max_daily_rooms
        } else {
            self.cfg.max_rooms
        };
        let code = {
            let mut rooms = self.rooms();
            if rooms.values().filter(|l| l.daily == daily).count() >= max {
                return Err(ErrorCode::ServerFull);
            }
            let mut code = wanted.unwrap_or_else(random_code);
            while rooms.contains_key(&code) {
                code = random_code();
            }
            rooms.insert(code.clone(), link.clone());
            code
        };
        tokio::spawn(Room::new(self.clone(), code.clone(), rx, conn, new).run());
        Ok((code, link))
    }

    // ---- daily board ----

    /// Finds or starts the run of this person. `asked`: the database does not
    /// know a finished run.
    pub fn daily(
        self: &Arc<Self>,
        conn: &Conn,
        name: &str,
        number: u32,
        asked: bool,
    ) -> Result<DailyStep, ErrorCode> {
        if self.cfg.daily_seed.is_none() {
            return Err(ErrorCode::DailyOff);
        }
        let who = &conn.identity;
        let mut found = self.runs.find(who, number);
        if matches!(found, Found::Nothing) {
            if !asked && **who != Identity::default() {
                return Ok(DailyStep::Ask);
            }
            let name = clean_name(name).unwrap_or_else(|| "Player".into());
            let max = self.cfg.max_daily_runs;
            found = self
                .runs
                .start(who, number, max, (name, random_code(), random_key()))
                .ok_or(ErrorCode::ServerFull)?;
        }
        match found {
            Found::Finished => Err(ErrorCode::AlreadyPlayed),
            Found::Live { code, key } => Ok(DailyStep::Enter { code, key }),
            Found::Parked(run) => self.open_run(conn, run).map(DailyStep::Opened),
            Found::Nothing => Err(ErrorCode::ServerFull),
        }
    }

    /// `resume` for a run whose room was closed while its player was away.
    pub fn reopen(self: &Arc<Self>, conn: &Conn, code: &str, key: &str) -> Option<Link> {
        let run = self
            .runs
            .find_by_key(&code.trim().to_ascii_uppercase(), key)?;
        self.runs.identify(run.id, &conn.identity);
        self.open_run(conn, run).ok()
    }

    fn open_run(self: &Arc<Self>, conn: &Conn, run: Opening) -> Result<Link, ErrorCode> {
        let (id, progress) = (run.id, run.progress.clone());
        let Some(seed) = &self.cfg.daily_seed else {
            return Err(ErrorCode::DailyOff);
        };
        let board = Daily::new(run.number, &seed.0);
        let wanted = run.code.clone();
        match self.open(conn.clone(), NewRoom::daily(board, run), Some(wanted)) {
            Ok((code, link)) => {
                self.runs.set_code(id, &code);
                Ok(link)
            }
            Err(e) => {
                self.runs.park(id, progress);
                Err(e)
            }
        }
    }

    /// Never longer than `daily_ask`. The question goes on in the background,
    /// which wakes the database for the next one.
    pub async fn ask_daily(&self, who: &Identity, number: u32) -> DailyStatus {
        let Ok(permit) = self.asking.clone().try_acquire_owned() else {
            return DailyStatus::Unknown;
        };
        let (ask, who) = (self.services.daily_status.clone(), who.clone());
        let answer = tokio::spawn(async move {
            let _permit = permit;
            ask(who, number).await
        });
        match timeout(self.cfg.daily_ask, answer).await {
            Ok(Ok(status)) => status,
            _ => DailyStatus::Unknown,
        }
    }

    pub fn finish_run(&self, id: RunId, number: u32, rolls: u32) {
        if let Some((identity, started_at)) = self.runs.finish(id) {
            self.services.save_run(DailyRun {
                identity,
                number,
                rolls,
                started_at,
                ended_at: SystemTime::now(),
            });
        }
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
