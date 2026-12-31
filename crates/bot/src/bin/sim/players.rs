//! Who sits at the table: the real bots, and stand-ins that exist only here.

use bot::Level;
use engine::{Cell, GameView, HOME, Move, Progress, Seat, YARD, cell_of};
use rand::Rng;
use rand::seq::IndexedRandom;

use crate::old_medium;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Player {
    Bot(Level),
    /// Medium that does not know about the options of the game.
    Plain,
    /// Medium of the first version.
    OldMedium,
    /// A simulated beginner. See `casual_move`.
    Casual,
    /// Any legal move, all equally likely.
    Random,
}

impl Player {
    pub const NAMES: [(&'static str, Self); 7] = [
        ("easy", Self::Bot(Level::Easy)),
        ("medium", Self::Bot(Level::Medium)),
        ("hard", Self::Bot(Level::Hard)),
        ("old-medium", Self::OldMedium),
        ("plain", Self::Plain),
        ("casual", Self::Casual),
        ("random", Self::Random),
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

    pub fn place<R: Rng>(self, view: &GameView, seat: Seat, rng: &mut R) -> ([Cell; 3], u8) {
        match self {
            Self::Bot(level) => bot::choose_markers(view, seat, level, rng),
            Self::Plain => bot::choose_markers(&classic(view), seat, Level::Medium, rng),
            Self::OldMedium => old_medium::place(view, seat, rng),
            Self::Casual | Self::Random => {
                let picked: Vec<Cell> = view
                    .layout
                    .placeable
                    .choose_multiple(rng, 3)
                    .copied()
                    .collect();
                ([picked[0], picked[1], picked[2]], rng.random_range(0..3))
            }
        }
    }

    pub fn play<R: Rng>(self, view: &GameView, seat: Seat, rng: &mut R) -> Move {
        match self {
            Self::Bot(level) => bot::choose_move(view, seat, level, rng),
            Self::Plain => bot::choose_move(&classic(view), seat, Level::Medium, rng),
            Self::OldMedium => old_medium::play(view, seat, rng),
            Self::Casual => casual_move(view, seat, rng),
            Self::Random => *view.legal.choose(rng).expect("a legal move"),
        }
    }
}

fn classic(view: &GameView) -> GameView {
    GameView {
        options: engine::Options::default(),
        ..view.clone()
    }
}

/// A guess at how a new player moves, not a measurement of one. It takes a home
/// move or a capture, then a token out of the yard. Otherwise it usually moves
/// the front token with the bigger die. It overlooks slides in one turn out of
/// five, and minds a marker in one turn out of seven.
fn casual_move<R: Rng>(view: &GameView, seat: Seat, rng: &mut R) -> Move {
    let sees_slides = rng.random_bool(0.8);
    let minds_markers = rng.random_bool(0.15);
    let hasty = rng.random_bool(0.15);
    let dice = view.dice.expect("dice are set while moving");
    let mine = view
        .seats
        .iter()
        .find(|s| s.seat == seat)
        .expect("own seat");
    let teams = view.options.teams;
    let same_side = |a: Seat, b: Seat| a == b || (teams && a % 2 == b % 2);
    let rank = |mv: &Move| -> (u8, i8, u8, Progress) {
        let from = mine.tokens[usize::from(mv.token)];
        let pips = dice[usize::from(mv.die)];
        if from == YARD {
            return (3, 0, pips, from);
        }
        let landing = from + pips as Progress;
        let slide = view.layout.slide(seat, landing).filter(|_| sees_slides);
        let to = slide.map_or(landing, |(_, to)| to);
        let cell = cell_of(seat, to);
        let captures = cell.is_some_and(|c| {
            !view.layout.is_safe(c)
                && view.seats.iter().any(|s| {
                    !same_side(s.seat, seat)
                        && s.tokens.iter().any(|&t| cell_of(s.seat, t) == Some(c))
                })
        });
        let marked = view
            .markers
            .iter()
            .any(|m| !same_side(m.owner, seat) && Some(m.cell) == cell);
        let class = match () {
            () if to == HOME => 5,
            () if captures => 4,
            () if minds_markers && marked => 1,
            () => 2,
        };
        (class, (to - landing).signum(), pips, from)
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
