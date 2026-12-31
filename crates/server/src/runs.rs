//! The daily runs of today, one per person.
//!
//! A run is played in a room like any other game. When its player is away the
//! room is closed and only the moves stay here, so that a run costs a few
//! hundred bytes. Everything else follows from the secret seed.

use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::SystemTime,
};

use accounts::Identity;
use engine::Move;
use subtle::ConstantTimeEq;
use tokio::time::Instant;

type Hash = [u8; 32];
pub type RunId = u64;

/// Where a run stands, for playing it again up to there.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Progress {
    pub moves: Vec<Move>,
    /// Can be more than the moves need: some rolls have no legal move.
    pub rolls: u32,
}

enum State {
    /// In a room.
    Live,
    Parked(Progress),
    Finished,
}

struct Run {
    number: u32,
    identity: Identity,
    name: String,
    code: String,
    key: String,
    started_at: SystemTime,
    touched: Instant,
    state: State,
}

/// What a room needs to go on with a run.
pub struct Opening {
    pub id: RunId,
    pub number: u32,
    pub name: String,
    pub code: String,
    pub key: String,
    pub progress: Progress,
}

pub enum Found {
    Nothing,
    Live { code: String, key: String },
    Parked(Opening),
    Finished,
}

#[derive(Default)]
pub struct Runs {
    // Never held across an await.
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    next_id: RunId,
    runs: HashMap<RunId, Run>,
    /// Session and guest hashes. The newest run of a person counts.
    people: HashMap<Hash, RunId>,
}

fn hashes(who: &Identity) -> impl Iterator<Item = Hash> {
    [who.session_hash, who.guest_hash].into_iter().flatten()
}

impl Inner {
    /// The run of this person on this board.
    fn of(&self, who: &Identity, number: u32) -> Option<RunId> {
        hashes(who)
            .filter_map(|h| self.people.get(&h).copied())
            .find(|id| self.runs.get(id).is_some_and(|r| r.number == number))
    }

    /// Someone who signs in during a run keeps it.
    fn identify(&mut self, id: RunId, who: &Identity) {
        let Some(run) = self.runs.get_mut(&id) else {
            return;
        };
        let old = &mut run.identity;
        old.session_hash = who.session_hash.or(old.session_hash);
        old.guest_hash = who.guest_hash.or(old.guest_hash);
        run.touched = Instant::now();
        for hash in hashes(who) {
            self.people.insert(hash, id);
        }
    }

    fn remove(&mut self, id: RunId) {
        self.runs.remove(&id);
        self.people.retain(|_, run| *run != id);
    }

    fn open(&mut self, id: RunId) -> Option<Opening> {
        let run = self.runs.get_mut(&id)?;
        let State::Parked(progress) = std::mem::replace(&mut run.state, State::Live) else {
            return None;
        };
        run.touched = Instant::now();
        Some(Opening {
            id,
            number: run.number,
            name: run.name.clone(),
            code: run.code.clone(),
            key: run.key.clone(),
            progress,
        })
    }

    /// Drops runs of earlier days, and at the limit the one that nobody has
    /// touched for the longest time. False if every run is being played.
    fn make_room(&mut self, number: u32, max: usize) -> bool {
        let live = |r: &Run| matches!(r.state, State::Live);
        let before = self.runs.len();
        self.runs.retain(|_, r| live(r) || r.number >= number);
        if self.runs.len() < before {
            let runs = &self.runs;
            self.people.retain(|_, id| runs.contains_key(id));
        }
        if self.runs.len() < max {
            return true;
        }
        let oldest = self
            .runs
            .iter()
            .filter(|(_, r)| !live(r))
            .min_by_key(|(_, r)| r.touched)
            .map(|(id, _)| *id);
        if let Some(id) = oldest {
            self.remove(id);
        }
        oldest.is_some()
    }

    fn add(&mut self, run: Run) -> RunId {
        self.next_id += 1;
        let (id, who) = (self.next_id, run.identity.clone());
        self.runs.insert(id, run);
        for hash in hashes(&who) {
            self.people.insert(hash, id);
        }
        id
    }
}

impl Runs {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A parked run that is found counts as live from here on.
    pub fn find(&self, who: &Identity, number: u32) -> Found {
        let mut inner = self.lock();
        let Some(id) = inner.of(who, number) else {
            return Found::Nothing;
        };
        inner.identify(id, who);
        match inner.runs.get(&id) {
            None => Found::Nothing,
            Some(run) => match run.state {
                State::Finished => Found::Finished,
                State::Live => Found::Live {
                    code: run.code.clone(),
                    key: run.key.clone(),
                },
                State::Parked(_) => inner.open(id).map_or(Found::Nothing, Found::Parked),
            },
        }
    }

    /// Finds a parked run by the code and key of its last room.
    pub fn find_by_key(&self, code: &str, key: &str) -> Option<Opening> {
        let mut inner = self.lock();
        let id = inner.runs.iter().find_map(|(id, r)| {
            let fits = r.code == code
                && matches!(r.state, State::Parked(_))
                && bool::from(r.key.as_bytes().ct_eq(key.as_bytes()));
            fits.then_some(*id)
        })?;
        inner.open(id)
    }

    /// Adds a new run, unless the person has one by now. `None` at the limit.
    pub fn start(
        &self,
        who: &Identity,
        number: u32,
        max: usize,
        (name, code, key): (String, String, String),
    ) -> Option<Found> {
        let mut inner = self.lock();
        if inner.of(who, number).is_some() {
            drop(inner);
            return Some(self.find(who, number));
        }
        if !inner.make_room(number, max) {
            return None;
        }
        let id = inner.add(Run {
            number,
            identity: who.clone(),
            name,
            code,
            key,
            started_at: SystemTime::now(),
            touched: Instant::now(),
            state: State::Parked(Progress::default()),
        });
        inner.open(id).map(Found::Parked)
    }

    /// The room of the run got another code, because the old one was taken.
    pub fn set_code(&self, id: RunId, code: &str) {
        if let Some(run) = self.lock().runs.get_mut(&id) {
            code.clone_into(&mut run.code);
        }
    }

    pub fn identify(&self, id: RunId, who: &Identity) {
        self.lock().identify(id, who);
    }

    /// The room is closed. A finished run stays finished.
    pub fn park(&self, id: RunId, progress: Progress) {
        let mut inner = self.lock();
        let Some(run) = inner.runs.get_mut(&id) else {
            return;
        };
        if matches!(run.state, State::Live) {
            run.state = State::Parked(progress);
            run.touched = Instant::now();
        }
    }

    /// Returns whose run it was, and when it started.
    pub fn finish(&self, id: RunId) -> Option<(Identity, SystemTime)> {
        let mut inner = self.lock();
        let run = inner.runs.get_mut(&id)?;
        run.state = State::Finished;
        Some((run.identity.clone(), run.started_at))
    }

    /// Remembers a run that the database knows, so that it is not asked again.
    pub fn mark_played(&self, who: &Identity, number: u32, max: usize) {
        let mut inner = self.lock();
        if inner.of(who, number).is_none() && inner.make_room(number, max) {
            inner.add(Run {
                number,
                identity: who.clone(),
                name: String::new(),
                code: String::new(),
                key: String::new(),
                started_at: SystemTime::now(),
                touched: Instant::now(),
                state: State::Finished,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guest(n: u8) -> Identity {
        Identity {
            session_hash: None,
            guest_hash: Some([n; 32]),
        }
    }

    fn start(runs: &Runs, who: &Identity, number: u32, max: usize) -> Option<RunId> {
        let text = |s: &str| s.to_owned();
        match runs.start(who, number, max, (text("N"), text("CODE"), text("key")))? {
            Found::Parked(opening) => Some(opening.id),
            _ => panic!("already there"),
        }
    }

    #[test]
    fn a_run_is_parked_and_found_again() {
        let runs = Runs::default();
        let id = start(&runs, &guest(1), 5, 9).unwrap();
        assert!(matches!(runs.find(&guest(1), 5), Found::Live { .. }));
        assert!(matches!(runs.find(&guest(2), 5), Found::Nothing));
        let progress = Progress {
            moves: vec![Move { token: 1, die: 0 }],
            rolls: 4,
        };
        runs.park(id, progress.clone());
        assert!(runs.find_by_key("CODE", "kex").is_none());
        // Signed in: found by the guest hash, and by the session from now on.
        let mut who = guest(1);
        who.session_hash = Some([7; 32]);
        let Found::Parked(opening) = runs.find(&who, 5) else {
            panic!("not found");
        };
        assert_eq!((opening.id, opening.progress), (id, progress));
        who.guest_hash = None;
        assert!(matches!(runs.find(&who, 5), Found::Live { .. }));
        assert_eq!(runs.finish(id).unwrap().0.guest_hash, Some([1; 32]));
        runs.park(id, Progress::default());
        assert!(matches!(runs.find(&who, 5), Found::Finished));
        // The next day is a new run.
        assert!(matches!(runs.find(&who, 6), Found::Nothing));
    }

    #[test]
    fn the_number_of_runs_is_limited() {
        let runs = Runs::default();
        let first = start(&runs, &guest(1), 5, 2).unwrap();
        let second = start(&runs, &guest(2), 5, 2).unwrap();
        // Both are being played.
        assert!(start(&runs, &guest(3), 5, 2).is_none());
        runs.park(second, Progress::default());
        runs.park(first, Progress::default());
        assert!(start(&runs, &guest(3), 5, 2).is_some());
        assert!(matches!(runs.find(&guest(2), 5), Found::Nothing));
        assert!(matches!(runs.find(&guest(1), 5), Found::Parked(_)));
        // On the next day the old ones go, except those still being played.
        start(&runs, &guest(4), 6, 9).unwrap();
        let inner = runs.lock();
        assert_eq!(inner.runs.len(), 3);
        assert_eq!(inner.people.len(), 3);
    }
}
