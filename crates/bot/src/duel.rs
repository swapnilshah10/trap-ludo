//! Exact win chances of two players on a board without markers. There are few
//! enough positions to solve them all by value iteration, once per layout.

use engine::{HOME, Layout, MAX_ROLLS_PER_TURN, Progress, SIDE_LEN, TRACK_LEN, YARD};
use std::sync::{Arc, Mutex, OnceLock};

use crate::model::{TRACK, advance, slides};

/// Token places: yard, track, home column and home.
const PLACES: usize = HOME as usize + 2;
/// Two tokens in any order.
const PAIRS: usize = PLACES * (PLACES + 1) / 2;
const WON: usize = PAIRS - 1;
const ROLLS: usize = MAX_ROLLS_PER_TURN as usize;
/// Stop when no chance changes by more than this in one sweep.
const TOLERANCE: f32 = 1e-3;

/// Value of a face without a legal move. Below every chance.
const NO_MOVE: f32 = -1.0;

/// Chance of the player to move, at `[mine * PAIRS + theirs]`.
type Table = Vec<f32>;

pub struct Duels {
    /// `[k - 1]`: the opponent sits `k` quarters of the board after the mover.
    first_roll: [Table; 3],
}

impl Duels {
    /// The tables of a layout, empty until somebody calls [`Duels::prepare`].
    fn slot(layout: &Layout) -> Arc<OnceLock<Self>> {
        type Slots = Vec<(Layout, Arc<OnceLock<Duels>>)>;
        static SLOTS: Mutex<Slots> = Mutex::new(Vec::new());
        let mut slots = SLOTS.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, slot)) = slots.iter().find(|(l, _)| l == layout) {
            return Arc::clone(slot);
        }
        // The tables are large, so keep only a few layouts.
        if slots.len() >= 4 {
            slots.remove(0);
        }
        let slot = Arc::new(OnceLock::new());
        slots.push((layout.clone(), Arc::clone(&slot)));
        slot
    }

    /// Solves the layout now, or waits for another thread that already does.
    pub fn prepare(layout: &Layout) {
        Self::slot(layout).get_or_init(|| Self::solve(layout));
    }

    /// Starts `prepare` on another thread when it is still needed.
    pub fn prepare_in_background(layout: &Layout) {
        static STARTED: Mutex<Vec<Layout>> = Mutex::new(Vec::new());
        if Self::slot(layout).get().is_some() {
            return;
        }
        let mut started = STARTED.lock().unwrap_or_else(|e| e.into_inner());
        if started.contains(layout) {
            return;
        }
        let owned = layout.clone();
        let spawned = std::thread::Builder::new()
            .name("bot-tables".into())
            .spawn(move || Self::prepare(&owned));
        if spawned.is_ok() {
            started.push(layout.clone());
        }
    }

    /// Runs `f` with the tables, or returns `None` when they are not ready.
    pub fn with<T>(layout: &Layout, f: impl FnOnce(&Self) -> T) -> Option<T> {
        Self::slot(layout).get().map(f)
    }

    /// Win chance of a player to move against one who sits `quarters` further.
    pub fn chance(&self, quarters: usize, mine: [Progress; 2], theirs: [Progress; 2]) -> f32 {
        self.first_roll[quarters - 1][pair(mine) * PAIRS + pair(theirs)]
    }

    fn solve(layout: &Layout) -> Self {
        let moves = Moves::new(layout);
        let [mut one, mut two, mut three] = [1, 2, 3].map(|q| Side::new(layout, q * SIDE_LEN));
        // Opposite players see the same board. For the other two gaps, the
        // reply to one is the other, so those are solved together.
        while two.sweep(&moves, None) > TOLERANCE {}
        while one
            .sweep(&moves, Some(&three.rolls[0]))
            .max(three.sweep(&moves, Some(&one.rolls[0])))
            > TOLERANCE
        {}
        Self {
            first_roll: [one, two, three].map(|side| {
                let [first, ..] = side.rolls;
                first
            }),
        }
    }
}

/// One token move, apart from what it does to the opponent.
#[derive(Clone, Copy)]
struct Go {
    pair: u16,
    /// Track progress where the token ends.
    at: Option<u8>,
    bonus: bool,
}

/// `[pair][face][token]`, `None` when illegal.
struct Moves(Vec<[[Option<Go>; 2]; 6]>);

impl Moves {
    fn new(layout: &Layout) -> Self {
        // Every side has the same layout, so seat 0 stands for all seats.
        let slide = slides(layout, 0);
        let go = |tokens: [Progress; 2], token: usize, pips: u8| {
            let landing = advance(tokens[token], pips)?;
            let to = *slide.get(landing as usize).unwrap_or(&landing);
            Some(Go {
                pair: pair([to, tokens[1 - token]]) as u16,
                at: Some(to as u8).filter(|&p| usize::from(p) < TRACK),
                bonus: pips == 6 || to == HOME,
            })
        };
        Self(
            (0..PAIRS)
                .map(|i| {
                    std::array::from_fn(|face| {
                        std::array::from_fn(|token| go(tokens(i), token, face as u8 + 1))
                    })
                })
                .collect(),
        )
    }
}

struct Side {
    /// `[r]`: chance before a roll, with `r` rolls already used this turn.
    rolls: [Table; ROLLS],
    /// `[theirs * TRACK + at]`: their pair after the mover lands on `at`.
    captured: Vec<u16>,
}

impl Side {
    fn new(layout: &Layout, gap: u8) -> Self {
        let captured = (0..PAIRS * TRACK)
            .map(|i| {
                let (theirs, at) = (tokens(i / TRACK), (i % TRACK) as u8);
                let there = ((at + TRACK_LEN - gap) % TRACK_LEN) as Progress;
                let hit = usize::from(there as u8) < TRACK && !layout.is_safe(at);
                pair(theirs.map(|t| if hit && t == there { YARD } else { t })) as u16
            })
            .collect();
        Self {
            rolls: std::array::from_fn(|_| vec![0.5; PAIRS * PAIRS]),
            captured,
        }
    }

    /// Improves every chance once and returns the largest change. `reply` is
    /// the opponent's first-roll table, or `None` when it is this side's own.
    fn sweep(&mut self, moves: &Moves, reply: Option<&Table>) -> f32 {
        let mut change = 0.0f32;
        // Won positions keep their start value: nothing ever reads them.
        for mine in (0..WON).rev() {
            for theirs in (0..WON).rev() {
                for used in (0..ROLLS).rev() {
                    let after = |mine: usize, theirs: usize, bonus: bool| {
                        if mine == WON {
                            1.0
                        } else if bonus && used + 1 < ROLLS {
                            self.rolls[used + 1][mine * PAIRS + theirs]
                        } else {
                            let reply = reply.unwrap_or(&self.rolls[0]);
                            1.0 - reply[theirs * PAIRS + mine]
                        }
                    };
                    let mut faces = [NO_MOVE; 6];
                    for (best, by_token) in faces.iter_mut().zip(&moves.0[mine]) {
                        for go in by_token.iter().flatten() {
                            let left = go.at.map_or(theirs, |at| {
                                usize::from(self.captured[theirs * TRACK + usize::from(at)])
                            });
                            let value =
                                after(usize::from(go.pair), left, go.bonus || left != theirs);
                            *best = best.max(value);
                        }
                    }
                    let value = better_of_two(faces, || after(mine, theirs, false));
                    let slot = &mut self.rolls[used][mine * PAIRS + theirs];
                    change = change.max((value - *slot).abs());
                    *slot = value;
                }
            }
        }
        change
    }
}

/// Mean over two dice when the mover takes the better face. `pass` is the value
/// when neither face has a move.
fn better_of_two(mut faces: [f32; 6], pass: impl Fn() -> f32) -> f32 {
    faces.sort_unstable_by(f32::total_cmp);
    // The k-th worst face decides 2k + 1 of the 36 rolls.
    let mut sum = 0.0;
    for (k, face) in (0u8..).zip(faces) {
        let value = if face == NO_MOVE { pass() } else { face };
        sum += f32::from(2 * k + 1) * value;
    }
    sum / 36.0
}

fn pair(tokens: [Progress; 2]) -> usize {
    let low = (tokens[0].min(tokens[1]) + 1) as usize;
    let high = (tokens[0].max(tokens[1]) + 1) as usize;
    high * (high + 1) / 2 + low
}

/// The reverse of `pair`.
fn tokens(pair: usize) -> [Progress; 2] {
    let mut high = 0;
    while (high + 1) * (high + 2) / 2 <= pair {
        high += 1;
    }
    let low = pair - high * (high + 1) / 2;
    [low as Progress - 1, high as Progress - 1]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pairs_have_one_number_each() {
        for i in 0..PAIRS {
            assert_eq!(pair(tokens(i)), i);
        }
        assert_eq!(tokens(WON), [HOME; 2]);
    }

    #[test]
    fn better_die_wins() {
        let faces = std::array::from_fn(|i| i as f32 + 1.0);
        let mean = better_of_two(faces, || unreachable!());
        assert!((mean - 161.0 / 36.0).abs() < 1e-5);
        assert_eq!(better_of_two([NO_MOVE; 6], || 7.0), 7.0);
    }
}
