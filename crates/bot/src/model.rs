//! What one token move does, from the public position only.

use engine::{GameView, HOME, Progress, Seat, YARD, cell_of};

#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub from: Progress,
    /// After a slide.
    pub to: Progress,
    pub captures: u8,
    pub captured_progress: f32,
    pub home: bool,
    /// The token ends where an opponent's trap could be.
    pub could_be_trapped: bool,
}

/// Partners do not capture or trap each other.
pub fn same_side(view: &GameView, a: Seat, b: Seat) -> bool {
    a == b || (view.options.teams && a % 2 == b % 2)
}

/// What `seat` gets from moving `token` by `die`. `None` when that is illegal.
pub fn step(view: &GameView, seat: Seat, token: u8, die: u8) -> Option<Step> {
    let mine = view.seats.iter().find(|s| s.seat == seat)?;
    let from = *mine.tokens.get(usize::from(token))?;
    let landing = match from {
        HOME => return None,
        YARD => matches!(die, 1 | 6).then_some(0)?,
        _ => Some(from + die as Progress).filter(|&p| p <= HOME)?,
    };
    let to = view.layout.slide(seat, landing).map_or(landing, |s| s.1);
    let mut step = Step {
        from,
        to,
        captures: 0,
        captured_progress: 0.0,
        home: to == HOME,
        could_be_trapped: false,
    };
    let Some(cell) = cell_of(seat, to) else {
        return Some(step);
    };
    let rivals = || {
        view.seats
            .iter()
            .filter(move |s| !same_side(view, seat, s.seat))
    };
    step.could_be_trapped = view.layout.placeable.contains(&cell) && rivals().any(|s| s.armed);
    if !view.layout.is_safe(cell) {
        for other in rivals() {
            for &t in &other.tokens {
                if cell_of(other.seat, t) == Some(cell) {
                    step.captures += 1;
                    step.captured_progress += f32::from(t);
                }
            }
        }
    }
    Some(step)
}
