//! The race: how far the players are.

use engine::{GameView, Seat};

/// Total progress of a seat, with -1 for a token in the yard.
pub fn total(view: &GameView, seat: Seat) -> i16 {
    view.seats
        .iter()
        .filter(|s| s.seat == seat)
        .flat_map(|s| s.tokens.iter().map(|&t| i16::from(t)))
        .sum()
}
