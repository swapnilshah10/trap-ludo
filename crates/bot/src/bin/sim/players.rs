//! Who sits at the table: the real bots, and a simulated beginner.

use bot::Level;
use engine::{Cell, GameView, HOME, Move, Progress, Seat, TrapKind, Traps, YARD, cell_of};
use rand::Rng;
use rand::seq::IndexedRandom;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Player {
    Bot(Level),
    /// A simulated beginner. See `casual_move`.
    Casual,
}

impl Player {
    const NAMES: [(&'static str, Self); 4] = [
        ("easy", Self::Bot(Level::Easy)),
        ("medium", Self::Bot(Level::Medium)),
        ("hard", Self::Bot(Level::Hard)),
        ("casual", Self::Casual),
    ];

    pub fn parse(name: &str) -> Option<Self> {
        Self::NAMES.iter().find(|n| n.0 == name).map(|n| n.1)
    }

    pub fn name(self) -> &'static str {
        Self::NAMES
            .iter()
            .find(|n| n.1 == self)
            .map_or("?", |n| n.0)
    }

    pub fn place<R: Rng>(self, view: &GameView, seat: Seat, rng: &mut R) -> (Cell, TrapKind) {
        match self {
            Self::Bot(level) => (
                bot::choose_trap_cell(view, seat, level, rng),
                bot::choose_trap(view, seat, level, rng),
            ),
            Self::Casual => {
                let kinds = [
                    TrapKind::Home,
                    TrapKind::Freeze,
                    TrapKind::Swap,
                    TrapKind::Steal,
                ];
                let cell = *view.layout.placeable.choose(rng).expect("a cell");
                let kind = match view.options.traps {
                    Traps::Classic => TrapKind::Home,
                    Traps::Mixed => *kinds.choose(rng).expect("a kind"),
                };
                (cell, kind)
            }
        }
    }

    pub fn play<R: Rng>(self, view: &GameView, seat: Seat, rng: &mut R) -> Move {
        match self {
            Self::Bot(level) => bot::choose_move(view, seat, level, rng),
            Self::Casual => casual_move(view, seat, rng),
        }
    }
}

/// A guess at how a new player moves, not a measurement of one. It takes a home
/// move or a capture, then a token out of the yard. Otherwise it usually moves
/// the front token. It overlooks slides in one turn out of five, and moves any
/// token in one turn out of seven.
fn casual_move<R: Rng>(view: &GameView, seat: Seat, rng: &mut R) -> Move {
    let sees_slides = rng.random_bool(0.8);
    let hasty = rng.random_bool(0.15);
    let die = view.die.expect("a die while moving");
    let mine = view
        .seats
        .iter()
        .find(|s| s.seat == seat)
        .expect("own seat");
    let teams = view.options.teams;
    let same_side = |a: Seat, b: Seat| a == b || (teams && a % 2 == b % 2);
    let rank = |mv: &Move| -> (u8, i8, Progress) {
        let from = mine.tokens[usize::from(mv.token)];
        if from == YARD {
            return (3, 0, from);
        }
        let landing = from + die as Progress;
        let slide = view.layout.slide(seat, landing).filter(|_| sees_slides);
        let to = slide.map_or(landing, |(_, to)| to);
        let captures = cell_of(seat, to).is_some_and(|c| {
            !view.layout.is_safe(c)
                && view.seats.iter().any(|s| {
                    !same_side(s.seat, seat)
                        && s.tokens.iter().any(|&t| cell_of(s.seat, t) == Some(c))
                })
        });
        let class = match () {
            () if to == HOME => 5,
            () if captures => 4,
            () => 2,
        };
        (class, (to - landing).signum(), from)
    };
    let best = view
        .legal
        .iter()
        .max_by_key(|mv| rank(mv))
        .expect("a legal move");
    if hasty && rank(best).0 < 3 {
        return *view.legal.choose(rng).expect("a legal move");
    }
    *best
}
