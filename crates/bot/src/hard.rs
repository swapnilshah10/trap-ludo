//! Hard bot: like Medium, and it captures the leader first.

use engine::{GameView, Seat, cell_of};

use crate::model::{Step, same_side};
use crate::{medium, race};

pub fn score(view: &GameView, seat: Seat, s: &Step) -> f32 {
    let mut score = medium::score(view, seat, s);
    if let Some(cell) = cell_of(seat, s.to).filter(|_| s.captures > 0) {
        let lead = view
            .seats
            .iter()
            .filter(|o| !same_side(view, seat, o.seat))
            .filter(|o| o.tokens.iter().any(|&t| cell_of(o.seat, t) == Some(cell)))
            .map(|o| race::total(view, o.seat) - race::total(view, seat))
            .max()
            .unwrap_or(0);
        score += 0.2 * f32::from(lead.max(0));
    }
    score
}
