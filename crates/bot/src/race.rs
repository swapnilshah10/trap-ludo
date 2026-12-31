//! Expected turns one player needs to bring both tokens home when nobody
//! interferes. Solved exactly once per layout, then used as a lookup table.

use engine::{HOME, Layout, MAX_ROLLS_PER_TURN, Progress};
use std::sync::{Arc, Mutex};

use crate::model::{advance, slides};

const N: usize = HOME as usize + 2;
const ROLLS: usize = MAX_ROLLS_PER_TURN as usize;

#[derive(Debug)]
pub struct Race {
    /// `[0]`: turns left when the next turn has not started.
    /// `[r]`: further turns left when a bonus roll is due after `r` rolls.
    table: [Vec<f32>; ROLLS],
}

impl Race {
    /// The first call for a layout solves it; later calls share the result.
    pub fn of(layout: &Layout) -> Arc<Self> {
        static SOLVED: Mutex<Vec<(Layout, Arc<Race>)>> = Mutex::new(Vec::new());
        let mut solved = SOLVED.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, race)) = solved.iter().find(|(l, _)| l == layout) {
            return Arc::clone(race);
        }
        let race = Arc::new(Self::solve(layout));
        if solved.len() >= 8 {
            solved.remove(0);
        }
        solved.push((layout.clone(), Arc::clone(&race)));
        race
    }

    pub fn turns(&self, tokens: [Progress; 2], rolls_used: usize) -> f32 {
        self.table[rolls_used][index(tokens[0], tokens[1])]
    }

    fn solve(layout: &Layout) -> Self {
        // Every side has the same layout, so seat 0 stands for all seats.
        let slide = slides(layout, 0);
        let go = |p: Progress, pips: u8| {
            let to = advance(p, pips)?;
            let slid = *slide.get(to as usize).unwrap_or(&to);
            Some((slid, pips == 6 || slid == HOME))
        };

        let mut table = [const { Vec::new() }; ROLLS];
        table.fill_with(|| vec![0.0f32; N * N]);
        for _ in 0..200 {
            let mut change = 0.0f32;
            for a in (-1..=HOME).rev() {
                for b in (a..=HOME).rev() {
                    if a == HOME {
                        continue; // Both home: zero turns left.
                    }
                    for r in (0..ROLLS).rev() {
                        // Best result per face, then the better of two dice.
                        let mut face = [f32::INFINITY; 6];
                        for (i, best) in face.iter_mut().enumerate() {
                            for (from, other) in [(a, b), (b, a)] {
                                let Some((to, bonus)) = go(from, i as u8 + 1) else {
                                    continue;
                                };
                                let next = if bonus && r + 1 < ROLLS { r + 1 } else { 0 };
                                *best = best.min(table[next][index(to, other)]);
                            }
                        }
                        let pass = table[0][index(a, b)];
                        let mut sum = 0.0;
                        for x in face {
                            for y in face {
                                let v = x.min(y);
                                sum += if v.is_finite() { v } else { pass };
                            }
                        }
                        let own_turn = if r == 0 { 1.0 } else { 0.0 };
                        let value = own_turn + sum / 36.0;
                        change = change.max((value - table[r][index(a, b)]).abs());
                        table[r][index(a, b)] = value;
                        table[r][index(b, a)] = value;
                    }
                }
            }
            if change < 1e-3 {
                break;
            }
        }
        Self { table }
    }
}

fn index(a: Progress, b: Progress) -> usize {
    (a + 1) as usize * N + (b + 1) as usize
}
