//! Accounts, game history and player stats, stored in Postgres.
//!
//! The database is optional and may be asleep: it stops when idle and takes
//! about 3 seconds to wake. Nothing here may delay or break a running game.
//! HTTP types: web/src/account/api-types.ts.

mod api;
mod config;
mod cookies;
mod counts;
mod daily;
mod db;
mod fakes;
mod google;
mod limit;
mod people;
mod rivals;
mod save;
mod stats;
mod text;
mod writer;

#[cfg(test)]
mod tests;

use std::{
    fmt,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, SystemTime},
};

use axum::Router;
use axum::http::HeaderMap;
use engine::{Cell, Event, Options, Seat, TrapKind};
use serde::{Deserialize, Serialize};
use tokio::sync::{Notify, mpsc, oneshot, watch};

use config::Config;
use cookies::Jar;
use db::Db;
use writer::Job;

pub use daily::{DailyRun, DailyStatus, daily_number, daily_resets_at};

/// How long `shutdown` waits. Waking the database takes about 3 seconds, and the
/// server stops waiting after 5, so this must be shorter to log what is lost.
const SHUTDOWN_TIME: Duration = Duration::from_millis(4200);

/// Who is behind a connection, taken from the request cookies without any
/// database call. It is resolved to an account when the game is saved.
/// Holds only hashes, so it is safe to keep in memory. Never log it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Identity {
    pub session_hash: Option<[u8; 32]>,
    pub guest_hash: Option<[u8; 32]>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GameMode {
    Online,
    Local,
}

#[derive(Clone, Debug)]
pub struct PlayerRecord {
    pub seat: Seat,
    pub name: String,
    /// `None` for a human, otherwise "easy", "medium" or "hard".
    pub bot: Option<String>,
    /// Set for online humans only. Pass-and-play seats share one device, so
    /// they never count towards anyone's stats.
    pub identity: Option<Identity>,
    /// Turns a bot played for this human.
    pub autopilot_turns: u32,
    pub left_early: bool,
}

#[derive(Clone, Debug)]
pub struct TimedEvent {
    /// Milliseconds since the game started.
    pub ms: u32,
    pub event: Event,
}

/// One game from the first placement to its end.
#[derive(Clone, Debug)]
pub struct GameRecord {
    pub mode: GameMode,
    /// 1 for the first game in a room, then 2, 3 for rematches.
    pub game_no: u32,
    pub started_at: SystemTime,
    pub ended_at: SystemTime,
    /// False when every human left before the end.
    pub finished: bool,
    pub players: Vec<PlayerRecord>,
    pub options: Options,
    /// Seat, its three cells, the index of the real trap, and its kind.
    pub markers: Vec<(Seat, [Cell; 3], u8, TrapKind)>,
    /// All events of the engine in order, `TimeUp` too: the game is played
    /// again from them to count what the players could have done.
    pub events: Vec<TimedEvent>,
    /// Best first. Empty when not finished.
    pub ranking: Vec<Seat>,
    /// Both partners in teams. Empty when not finished.
    pub winners: Vec<Seat>,
}

/// Cheap to clone. The default has no database: guests only, nothing saved.
#[derive(Clone)]
pub struct Accounts {
    inner: Arc<Inner>,
}

struct Inner {
    cfg: Config,
    db: Option<Db>,
    keys: google::Keys,
    limits: limit::Limits,
    jobs: Option<mpsc::Sender<Job>>,
    /// Games in the queue, with the one being saved.
    waiting: AtomicUsize,
    /// Finished daily runs that are not stored yet.
    daily_waiting: Mutex<Vec<Arc<DailyRun>>>,
    tracks: Mutex<Vec<save::Track>>,
    /// Another request just used the database, or many tracking rows wait.
    db_awake: Notify,
    stopping: watch::Sender<bool>,
}

impl Inner {
    fn new(cfg: Config, jobs: Option<mpsc::Sender<Job>>) -> Self {
        Self {
            db: cfg.database.clone().map(Db::new),
            keys: google::Keys::new(cfg.google_keys_url.clone()),
            cfg,
            limits: limit::Limits::default(),
            jobs,
            waiting: AtomicUsize::new(0),
            daily_waiting: Mutex::default(),
            tracks: Mutex::default(),
            db_awake: Notify::new(),
            stopping: watch::Sender::new(false),
        }
    }

    fn jar(&self) -> Jar {
        Jar {
            secure: self.cfg.origin.is_https(),
        }
    }
}

impl Default for Accounts {
    fn default() -> Self {
        Self {
            inner: Arc::new(Inner::new(Config::default(), None)),
        }
    }
}

/// Shows no settings: the database address holds a password.
impl fmt::Debug for Accounts {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Accounts")
            .field("saving", &self.inner.db.is_some())
            .finish_non_exhaustive()
    }
}

impl Accounts {
    /// Without DATABASE_URL everything still works: guests only, nothing saved.
    /// Fails only for settings of a wrong form, never because of the database.
    pub async fn from_env() -> anyhow::Result<Self> {
        Ok(Self::start(Config::from_env()?))
    }

    fn start(cfg: Config) -> Self {
        if cfg.database.is_none() {
            tracing::info!("no DATABASE_URL: accounts are off and games are not saved");
            return Self {
                inner: Arc::new(Inner::new(cfg, None)),
            };
        }
        let (tx, rx) = mpsc::channel(writer::MAX_GAMES);
        let inner = Arc::new(Inner::new(cfg, Some(tx)));
        tokio::spawn(writer::run(inner.clone(), rx));
        Self { inner }
    }

    /// Routes under /api. The server merges this into its own router.
    pub fn router(&self) -> Router {
        api::router(self.inner.clone())
    }

    /// Reads the cookies of the WebSocket upgrade request.
    pub fn identify(&self, headers: &HeaderMap) -> Identity {
        let sent = self.inner.jar().read(headers);
        Identity {
            session_hash: sent.session.map(|t| t.hash()),
            guest_hash: sent.guest.map(|t| t.hash()),
        }
    }

    /// Returns at once. A bounded background queue saves the game.
    pub fn record(&self, game: GameRecord) {
        let Some(jobs) = &self.inner.jobs else { return };
        let item = Box::new(save::Queued {
            key: cookies::random_bytes(),
            game,
        });
        self.inner.waiting.fetch_add(1, Ordering::Relaxed);
        if let Err(e) = jobs.try_send(Job::Game(item)) {
            self.inner.waiting.fetch_sub(1, Ordering::Relaxed);
            if let Job::Game(item) = e.into_inner() {
                writer::log_dropped(&item, "queue is full");
            }
        }
    }

    /// Has this person already finished the board `number`? Waits up to about
    /// 6 seconds for a sleeping database, and answers `Unknown` after that.
    pub async fn daily_status(&self, who: &Identity, number: u32) -> DailyStatus {
        daily::status(&self.inner, who, number).await
    }

    /// Returns at once. A person's first finished run of a board is kept, and
    /// later ones are ignored. Call it only for finished runs.
    pub fn save_daily(&self, run: DailyRun) {
        daily::queue(&self.inner, run);
    }

    /// Waits a few seconds at most for queued games to be saved.
    pub async fn shutdown(&self) {
        let (Some(jobs), Some(db)) = (&self.inner.jobs, &self.inner.db) else {
            return;
        };
        self.inner.stopping.send_replace(true);
        let (tx, rx) = oneshot::channel();
        let saved = async { jobs.send(Job::Flush(tx)).await.is_ok() && rx.await.is_ok() };
        if !tokio::time::timeout(SHUTDOWN_TIME, saved)
            .await
            .unwrap_or(false)
        {
            let games = self.inner.waiting.load(Ordering::Relaxed);
            tracing::error!(games, "stopped before everything was saved, these are lost");
        }
        let _ = tokio::time::timeout(Duration::from_millis(300), db.close()).await;
    }
}
