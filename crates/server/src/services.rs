//! What the game server needs from accounts and history. Tests put doubles here.

use std::{
    panic::{AssertUnwindSafe, catch_unwind},
    sync::Arc,
};

use accounts::{Accounts, DailyRun, DailyStatus, GameRecord, Identity};
use axum::{Router, http::HeaderMap};
use futures_util::future::BoxFuture;

type Identify = dyn Fn(&HeaderMap) -> Identity + Send + Sync;
type Record = dyn Fn(GameRecord) + Send + Sync;
type AskDaily = dyn Fn(Identity, u32) -> BoxFuture<'static, DailyStatus> + Send + Sync;
type SaveDaily = dyn Fn(DailyRun) + Send + Sync;

#[derive(Clone)]
pub struct Services {
    /// Routes under `/api`.
    pub api: Router,
    pub identify: Arc<Identify>,
    pub record: Arc<Record>,
    /// Has this person finished this daily board? May be slow.
    pub daily_status: Arc<AskDaily>,
    pub save_daily: Arc<SaveDaily>,
}

impl Services {
    /// Guests only, and nothing is saved.
    pub fn none() -> Self {
        Self {
            api: Router::new(),
            identify: Arc::new(|_| Identity::default()),
            record: Arc::new(|_| {}),
            daily_status: Arc::new(|_, _| Box::pin(async { DailyStatus::Unknown })),
            save_daily: Arc::new(|_| {}),
        }
    }

    /// A failure while saving must not reach the room.
    pub(crate) fn save(&self, game: GameRecord) {
        if catch_unwind(AssertUnwindSafe(|| (self.record)(game))).is_err() {
            tracing::error!("could not hand over a game record");
        }
    }

    pub(crate) fn save_run(&self, run: DailyRun) {
        if catch_unwind(AssertUnwindSafe(|| (self.save_daily)(run))).is_err() {
            tracing::error!("could not hand over a daily run");
        }
    }
}

impl From<&Accounts> for Services {
    fn from(accounts: &Accounts) -> Self {
        let (a, b, c, d) = (
            accounts.clone(),
            accounts.clone(),
            accounts.clone(),
            accounts.clone(),
        );
        Self {
            api: accounts.router(),
            identify: Arc::new(move |headers| a.identify(headers)),
            record: Arc::new(move |game| b.record(game)),
            daily_status: Arc::new(move |who, number| {
                let accounts = c.clone();
                Box::pin(async move { accounts.daily_status(&who, number).await })
            }),
            save_daily: Arc::new(move |run| d.save_daily(run)),
        }
    }
}
