//! What the game server needs from accounts and history. Tests put doubles here.

use std::{
    panic::{AssertUnwindSafe, catch_unwind},
    sync::Arc,
};

use accounts::{Accounts, GameRecord, Identity};
use axum::{Router, http::HeaderMap};

type Identify = dyn Fn(&HeaderMap) -> Identity + Send + Sync;
type Record = dyn Fn(GameRecord) + Send + Sync;

#[derive(Clone)]
pub struct Services {
    /// Routes under `/api`.
    pub api: Router,
    pub identify: Arc<Identify>,
    pub record: Arc<Record>,
}

impl Services {
    /// Guests only, and nothing is saved.
    pub fn none() -> Self {
        Self {
            api: Router::new(),
            identify: Arc::new(|_| Identity::default()),
            record: Arc::new(|_| {}),
        }
    }

    /// A failure while saving must not reach the room.
    pub(crate) fn save(&self, game: GameRecord) {
        if catch_unwind(AssertUnwindSafe(|| (self.record)(game))).is_err() {
            tracing::error!("could not hand over a game record");
        }
    }
}

impl From<&Accounts> for Services {
    fn from(accounts: &Accounts) -> Self {
        let (a, b) = (accounts.clone(), accounts.clone());
        Self {
            api: accounts.router(),
            identify: Arc::new(move |headers| a.identify(headers)),
            record: Arc::new(move |game| b.record(game)),
        }
    }
}
