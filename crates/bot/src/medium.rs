//! Medium bot: a plain score for where a move ends.

use engine::{GameView, Seat, YARD};

use crate::duel::threat;
use crate::model::Step;

/// Chance that a threatened token is really captured, per opponent in reach.
const CAPTURE_RISK: f32 = 0.16;
/// Chance that a trap cell holds a trap.
const TRAP_RISK: f32 = 0.06;

pub fn score(view: &GameView, seat: Seat, s: &Step) -> f32 {
    let mut score = f32::from(s.to - s.from);
    if s.from == YARD {
        score += 12.0;
    }
    if s.home {
        score += 20.0;
    }
    if s.captures > 0 {
        score += 10.0 + s.captured_progress;
    }
    let walked = f32::from(s.to) + 8.0;
    if s.could_be_trapped {
        score -= TRAP_RISK * walked;
    }
    score -= CAPTURE_RISK * threat(view, seat, s.to).min(3.0) * walked;
    score + CAPTURE_RISK * threat(view, seat, s.from).min(3.0) * (f32::from(s.from) + 8.0)
}
