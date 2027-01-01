//! How much danger a token is in from the opponents behind it.

use engine::{GameView, Progress, Seat, TRACK_LEN, cell_of};

use crate::model::same_side;

/// Rough number of capture chances against a token of `seat` on `progress`:
/// each opponent token up to six cells behind counts 1.
pub fn threat(view: &GameView, seat: Seat, progress: Progress) -> f32 {
    let Some(cell) = cell_of(seat, progress) else {
        return 0.0;
    };
    if view.layout.is_safe(cell) {
        return 0.0;
    }
    let mut threat = 0.0;
    for other in view.seats.iter().filter(|s| !same_side(view, seat, s.seat)) {
        for &t in &other.tokens {
            let Some(behind) = cell_of(other.seat, t) else {
                continue;
            };
            let gap = (cell + TRACK_LEN - behind) % TRACK_LEN;
            if (1..=6).contains(&gap) {
                threat += 1.0;
            }
        }
    }
    threat
}
