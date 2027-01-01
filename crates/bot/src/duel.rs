//! Exact win chances of two players with two pieces each who sit opposite, on a
//! board without traps. There are few enough positions to solve them all by
//! value iteration, once per layout.

use engine::{HOME, Layout, MAX_ROLLS_PER_TURN, Progress, TRACK_LEN, YARD};
use std::sync::{Arc, Mutex, OnceLock};

/// Token places: yard, track, home column and home.
const PLACES: usize = HOME as usize + 2;
/// Two tokens in any order.
const PAIRS: usize = PLACES * (PLACES + 1) / 2;
const WON: usize = PAIRS - 1;
const ROLLS: usize = MAX_ROLLS_PER_TURN as usize;
/// Track progress is below this.
const TRACK: usize = TRACK_LEN as usize - 1;
/// Seat 2 sits half the board after seat 0.
const GAP: u8 = TRACK_LEN / 2;
/// Stop when no chance changes by more than this in one sweep.
const TOLERANCE: f32 = 1e-3;

/// Chance of the player to move, at `[mine * PAIRS + theirs]`.
pub struct Duel {
    table: Vec<f32>,
}

type Slot = Arc<OnceLock<Duel>>;

/// The table of a layout, empty until somebody calls [`prepare`].
fn slot(layout: &Layout) -> Slot {
    static SLOTS: Mutex<Vec<(Layout, Slot)>> = Mutex::new(Vec::new());
    let mut slots = SLOTS.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, slot)) = slots.iter().find(|(l, _)| l == layout) {
        return Arc::clone(slot);
    }
    // A table takes 12 MB, so keep only one.
    slots.clear();
    let slot = Slot::default();
    slots.push((layout.clone(), Arc::clone(&slot)));
    slot
}

/// Solves the layout now, or waits for another thread that already does.
pub fn prepare(layout: &Layout) {
    slot(layout).get_or_init(|| Duel::solve(layout));
}

/// Runs `f` with the table, or returns `None` when it is not ready.
pub fn with<T>(layout: &Layout, f: impl FnOnce(&Duel) -> T) -> Option<T> {
    slot(layout).get().map(f)
}

impl Duel {
    /// Win chance of a player who is about to start a turn.
    pub fn chance(&self, mine: [Progress; 2], theirs: [Progress; 2]) -> f32 {
        self.table[pair(mine) * PAIRS + pair(theirs)]
    }

    fn solve(layout: &Layout) -> Self {
        // `[pair][face][token]`: the pair after the move, the track progress
        // where the token ends, and whether it brings another roll. Every side
        // has the same layout, so seat 0 stands for both.
        let go = |tokens: [Progress; 2], token: usize, die: u8| {
            let from = tokens[token];
            let landing = match from {
                HOME => return None,
                YARD => matches!(die, 1 | 6).then_some(0)?,
                _ => Some(from + die as Progress).filter(|&p| p <= HOME)?,
            };
            let to = layout.slide(0, landing).map_or(landing, |s| s.1);
            Some((
                pair([to, tokens[1 - token]]) as u16,
                Some(to as u8).filter(|&p| usize::from(p) < TRACK),
                die == 6 || to == HOME,
            ))
        };
        let moves: Vec<[[_; 2]; 6]> = (0..PAIRS)
            .map(|i| {
                std::array::from_fn(|face| {
                    std::array::from_fn(|token| go(tokens(i), token, face as u8 + 1))
                })
            })
            .collect();
        // `[theirs * TRACK + at]`: their pair after the mover lands on `at`.
        let captured: Vec<u16> = (0..PAIRS * TRACK)
            .map(|i| {
                let (theirs, at) = (tokens(i / TRACK), (i % TRACK) as u8);
                let there = ((at + TRACK_LEN - GAP) % TRACK_LEN) as Progress;
                let hit = usize::from(there as u8) < TRACK && !layout.is_safe(at);
                pair(theirs.map(|t| if hit && t == there { YARD } else { t })) as u16
            })
            .collect();

        // `[r]`: chance before a roll, with `r` rolls already used this turn.
        let mut rolls: [Vec<f32>; ROLLS] = std::array::from_fn(|_| vec![0.5; PAIRS * PAIRS]);
        let mut change = 1.0;
        while change > TOLERANCE {
            change = 0.0f32;
            // Won positions keep their start value: nothing ever reads them.
            for mine in (0..WON).rev() {
                for theirs in (0..WON).rev() {
                    for used in (0..ROLLS).rev() {
                        let after = |mine: usize, theirs: usize, bonus: bool| {
                            if mine == WON {
                                1.0
                            } else if bonus && used + 1 < ROLLS {
                                rolls[used + 1][mine * PAIRS + theirs]
                            } else {
                                1.0 - rolls[0][theirs * PAIRS + mine]
                            }
                        };
                        let mut sum = 0.0;
                        for by_token in &moves[mine] {
                            let mut best = -1.0f32;
                            for &(next, at, bonus) in by_token.iter().flatten() {
                                let left = at.map_or(theirs, |at| {
                                    usize::from(captured[theirs * TRACK + usize::from(at)])
                                });
                                let value = after(usize::from(next), left, bonus || left != theirs);
                                best = best.max(value);
                            }
                            sum += if best < 0.0 {
                                after(mine, theirs, false)
                            } else {
                                best
                            };
                        }
                        let value = sum / 6.0;
                        let slot = &mut rolls[used][mine * PAIRS + theirs];
                        change = change.max((value - *slot).abs());
                        *slot = value;
                    }
                }
            }
        }
        let [table, ..] = rolls;
        Self { table }
    }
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
}
