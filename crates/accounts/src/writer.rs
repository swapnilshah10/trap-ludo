//! The background task that saves games and tracking rows.

use std::{
    sync::{Arc, PoisonError, atomic::Ordering},
    time::Duration,
};

use tokio::{
    sync::{mpsc, oneshot},
    time::{Instant, sleep},
};

use crate::{
    DailyRun, Inner, daily,
    db::{self, Db},
    save::{self, Queued, Track},
};

pub const MAX_GAMES: usize = 200;
/// Tracking rows kept in memory. They wait until the database is awake for
/// another reason, or until this many wait, or for an hour.
pub const MAX_TRACKS: usize = 2000;
pub const MANY_TRACKS: usize = 500;
const TRACK_WAIT: Duration = Duration::from_secs(3600);
const CLEAN_EVERY: Duration = Duration::from_secs(24 * 3600);
const CONNECT_WAIT: Duration = Duration::from_secs(15);
const MAX_PAUSE: Duration = Duration::from_secs(30);
/// Tries for a game when the connection works but the save fails.
const MAX_FAILURES: u32 = 6;

pub enum Job {
    Game(Box<Queued>),
    Daily(Arc<DailyRun>),
    /// Answers when everything before it is done.
    Flush(oneshot::Sender<()>),
}

pub async fn run(inner: Arc<Inner>, mut jobs: mpsc::Receiver<Job>) {
    let Some(db) = &inner.db else { return };
    let mut writer = Writer {
        inner: &inner,
        db,
        cleaned: None,
    };
    writer.prepare().await;
    loop {
        tokio::select! {
            biased;
            job = jobs.recv() => match job {
                Some(Job::Game(item)) => {
                    writer.save(Item::Game(&item)).await;
                    inner.waiting.fetch_sub(1, Ordering::Relaxed);
                }
                Some(Job::Daily(run)) => {
                    writer.save(Item::Daily(&run)).await;
                    inner.daily_waiting().retain(|r| !Arc::ptr_eq(r, &run));
                    inner.waiting.fetch_sub(1, Ordering::Relaxed);
                }
                Some(Job::Flush(done)) => {
                    writer.save_tracks().await;
                    let _ = done.send(());
                    continue;
                }
                None => return,
            },
            () = inner.db_awake.notified() => {}
            () = sleep(TRACK_WAIT) => {
                if inner.tracks().is_empty() {
                    continue;
                }
            }
        }
        writer.save_tracks().await;
        writer.clean().await;
    }
}

#[derive(Clone, Copy)]
enum Item<'a> {
    Game(&'a Queued),
    Daily(&'a DailyRun),
}

struct Writer<'a> {
    inner: &'a Inner,
    db: &'a Db,
    cleaned: Option<Instant>,
}

impl Writer<'_> {
    /// Creates the tables. The server is already running meanwhile.
    async fn prepare(&mut self) {
        let mut pause = Duration::from_secs(1);
        while let Err(e) = self.db.conn(CONNECT_WAIT).await {
            tracing::warn!(
                reason = db::reason(&e),
                "database is not ready, trying again"
            );
            self.pause(&mut pause).await;
        }
        tracing::info!("database is ready");
        self.clean().await;
    }

    async fn save(&self, item: Item<'_>) {
        let mut pause = Duration::from_secs(1);
        let mut failures = 0;
        loop {
            let error = match self.db.conn(CONNECT_WAIT).await {
                Ok(mut conn) => {
                    let saved = match item {
                        Item::Game(game) => save::save_game(&mut conn, game).await,
                        Item::Daily(run) => daily::save(&mut conn, run).await,
                    };
                    let Err(e) = saved else { return };
                    failures += 1;
                    if !db::is_temporary(&e) || failures >= MAX_FAILURES {
                        let reason = db::reason(&e);
                        match item {
                            Item::Game(game) => log_dropped(game, &reason),
                            Item::Daily(run) => daily::log_dropped(run, &reason),
                        }
                        return;
                    }
                    e
                }
                // Never a reason to drop a game: the queue is bounded.
                Err(e) => e,
            };
            tracing::warn!(reason = db::reason(&error), "not saved yet, trying again");
            self.pause(&mut pause).await;
        }
    }

    async fn save_tracks(&self) {
        if self.inner.tracks().is_empty() {
            return;
        }
        // On failure the rows stay in memory for the next time.
        let Ok(mut conn) = self.db.conn(CONNECT_WAIT).await else {
            return;
        };
        let rows: Vec<Track> = std::mem::take(&mut *self.inner.tracks());
        if let Err(e) = save::save_tracks(&mut conn, &rows).await {
            tracing::warn!(
                rows = rows.len(),
                reason = db::reason(&e),
                "tracking rows dropped"
            );
        }
    }

    /// Called only when the database is awake anyway.
    async fn clean(&mut self) {
        if self.cleaned.is_some_and(|t| t.elapsed() < CLEAN_EVERY) {
            return;
        }
        let Ok(mut conn) = self.db.conn(CONNECT_WAIT).await else {
            return;
        };
        self.cleaned = Some(Instant::now());
        if let Err(e) = save::remove_old(&mut conn).await {
            tracing::warn!(reason = db::reason(&e), "old data not removed");
        }
    }

    /// Doubles each time. Short while the server is stopping.
    async fn pause(&self, next: &mut Duration) {
        let mut stopping = self.inner.stopping.subscribe();
        let stopped = *stopping.borrow_and_update();
        if stopped {
            sleep(Duration::from_millis(200)).await;
            return;
        }
        tokio::select! {
            () = sleep(*next) => {}
            _ = stopping.changed() => {}
        }
        *next = (*next * 2).min(MAX_PAUSE);
    }
}

/// Names and identities stay out of the log.
pub fn log_dropped(item: &Queued, reason: &str) {
    tracing::error!(
        reason,
        mode = save::mode_text(item.game.mode),
        game_no = item.game.game_no,
        players = item.game.players.len(),
        events = item.game.events.len(),
        "game dropped, not saved"
    );
}

impl Inner {
    pub fn tracks(&self) -> std::sync::MutexGuard<'_, Vec<Track>> {
        self.tracks.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
