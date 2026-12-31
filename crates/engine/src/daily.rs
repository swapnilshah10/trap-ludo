//! The daily board: one solo run per day, the same for everyone.
//!
//! Everything follows from the day number and a secret seed. The output must
//! stay the same in every later version, because runs in progress and saved
//! results depend on it. A test pins it.

use hmac::{Hmac, Mac};
use sha2::Sha256;

use crate::{Cell, Game, Layout, Seat, TrapKind, game::Marker};

/// Owner of the daily markers. This seat has no tokens and is not in
/// `GameView::seats`.
pub const MILO: Seat = 2;

const FLAGS: usize = 6;
const REAL_FLAGS: usize = 2;
const DAY_SECS: u64 = 86_400;
/// 31 December 2026, 00:00 IST, in Unix seconds.
const DAY_ONE: u64 = 1_798_655_400;

/// Number of the daily board at a time in Unix seconds. Day 1 starts on
/// 31 December 2026 at 00:00 IST. Any earlier time is 0, which is not a board.
pub fn daily_number(unix_secs: u64) -> u32 {
    match unix_secs.checked_sub(DAY_ONE) {
        Some(since) => u32::try_from(since / DAY_SECS + 1).unwrap_or(u32::MAX),
        None => 0,
    }
}

/// When a board starts, in Unix seconds. Board `n` ends when `n + 1` starts.
pub fn daily_starts_at(number: u32) -> u64 {
    DAY_ONE + u64::from(number) * DAY_SECS - DAY_SECS
}

/// The board of one day. Keep it on the server: it knows the future dice.
#[derive(Clone)]
pub struct Daily {
    number: u32,
    key: Hmac<Sha256>,
}

impl Daily {
    /// `secret` must be random, at least 16 bytes, and never change. Whoever
    /// can guess it knows all boards.
    pub fn new(number: u32, secret: &[u8]) -> Self {
        let key = Hmac::new_from_slice(secret).expect("HMAC takes a key of any length");
        Self { number, key }
    }

    pub fn number(&self) -> u32 {
        self.number
    }

    pub fn layout(&self) -> Layout {
        Layout::daily(self.number)
    }

    /// A new run for seat 0, in `Rolling`. No view tells which flags are real.
    ///
    /// Play it with `roll(0, daily.dice(game.rolls_total()))` and `play(0, _)`.
    /// Every roll is a turn of its own: there are `Turn` events but no `Bonus`.
    /// The score is `rolls_total` when the phase is `Over`.
    pub fn game(&self) -> Game {
        let layout = self.layout();
        let mut random = Stream::new(self, b"flags", 0);
        let mut cells = layout.placeable.clone();
        for i in 0..FLAGS {
            let j = i + random.below(cells.len() - i);
            cells.swap(i, j);
        }
        // The first of the shuffled cells are the real ones.
        let mut flags: Vec<(Cell, bool)> = (0..FLAGS).map(|i| (cells[i], i < REAL_FLAGS)).collect();
        flags.sort_unstable();
        let markers = (MILO * 3..)
            .zip(flags)
            .map(|(id, (cell, real))| Marker {
                id,
                owner: MILO,
                cell,
                real,
                kind: TrapKind::Home,
            })
            .collect();
        Game::solo(layout, markers)
    }

    /// The dice of roll `n`, counted from 0.
    pub fn dice(&self, n: u32) -> [u8; 2] {
        let mut random = Stream::new(self, b"dice", n);
        [(); 2].map(|()| random.below(6) as u8 + 1)
    }
}

/// Without the seed, which must not end up in a log.
impl std::fmt::Debug for Daily {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Daily")
            .field("number", &self.number)
            .finish_non_exhaustive()
    }
}

/// Random bytes for one purpose: HMAC of (purpose, day, index, block).
struct Stream {
    key: Hmac<Sha256>,
    block: u32,
    bytes: Vec<u8>,
}

impl Stream {
    fn new(daily: &Daily, purpose: &[u8], index: u32) -> Self {
        let mut key = daily.key.clone();
        key.update(b"trap-ludo daily v1 ");
        key.update(purpose);
        key.update(&[0]);
        key.update(&daily.number.to_be_bytes());
        key.update(&index.to_be_bytes());
        Self {
            key,
            block: 0,
            bytes: Vec::new(),
        }
    }

    /// Uniform in `0..n`, for an `n` of at most 256.
    fn below(&mut self, n: usize) -> usize {
        loop {
            let Some(byte) = self.bytes.pop() else {
                let mut block = self.key.clone();
                block.update(&self.block.to_be_bytes());
                self.block += 1;
                self.bytes = block.finalize().into_bytes().to_vec();
                continue;
            };
            // Bytes past the last full multiple of n would favour low numbers.
            if usize::from(byte) < 256 - 256 % n {
                return usize::from(byte) % n;
            }
        }
    }
}
