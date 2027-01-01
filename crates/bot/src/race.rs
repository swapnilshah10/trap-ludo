//! One token on its own: how many rolls it still needs, and how often it stops
//! on each place. Small enough to work out for every choice.

use engine::{HOME, Layout, Progress, YARD};

/// Places of a token, from the yard to home.
const PLACES: usize = HOME as usize + 2;
/// A token in the yard needs a 1 or a 6, but usually other tokens can use the
/// other rolls, so the wait counts for less than its 3 rolls.
const LEAVE: f32 = 2.5;

pub struct Race {
    rolls: [f32; PLACES],
}

impl Race {
    pub fn new(layout: &Layout) -> Self {
        let mut rolls = [0.0f32; PLACES];
        // Moves only go forward, except on snakes, so a few sweeps settle it.
        for _ in 0..8 {
            for p in (0..HOME).rev() {
                let (mut sum, mut moves) = (0.0, 0.0);
                for die in 1..=6 {
                    let to = p + die;
                    if to <= HOME {
                        let to = layout.slide(0, to).map_or(to, |s| s.1);
                        sum += rolls[place(to)];
                        moves += 1.0;
                    }
                }
                // Near home other tokens use the rolls that are too large.
                let waits = (6.0 - moves) * 0.5;
                rolls[place(p)] = (waits + moves + sum) / moves;
            }
        }
        rolls[place(YARD)] = LEAVE + rolls[place(0)];
        Self { rolls }
    }

    /// Rolls still needed from `p`.
    pub fn left(&self, p: Progress) -> f32 {
        self.rolls[place(p)]
    }
}

/// How often a token on its way stops on each progress.
pub fn visits(layout: &Layout) -> [f32; PLACES] {
    let mut visits = [0.0f32; PLACES];
    visits[place(0)] = 1.0;
    for _ in 0..4 {
        let mut next = [0.0f32; PLACES];
        next[place(0)] = 1.0;
        for p in 0..HOME {
            for die in 1..=6 {
                let to = p + die;
                if to <= HOME {
                    let to = layout.slide(0, to).map_or(to, |s| s.1);
                    next[place(to)] += visits[place(p)] / 6.0;
                }
            }
        }
        visits = next;
    }
    visits
}

fn place(p: Progress) -> usize {
    (p + 1) as usize
}
