//! Bots see only a `GameView`, so they cannot know hidden traps.

mod duel;
mod hard;
mod medium;
mod model;
mod race;

use engine::{Cell, GameView, Layout, Move, SIDE_LEN, Seat, TRACK_LEN, TrapKind, Traps};
use model::Step;
use rand::Rng;
use rand::seq::IndexedRandom;
use serde::{Deserialize, Serialize};

const KINDS: [TrapKind; 4] = [
    TrapKind::Home,
    TrapKind::Freeze,
    TrapKind::Swap,
    TrapKind::Steal,
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    Easy,
    Medium,
    Hard,
}

/// How often Easy plays a clumsy move while it is in the lead. When it is not,
/// it plays ordinary casual moves.
const EASY_CLUMSY: f64 = 0.2;

/// In teams, how often Easy plays a clumsy move while it is ahead of its
/// partner. A new player's Easy partner is mostly behind the player, so this
/// slows the opponents more than it slows the partner.
const EASY_TEAM_CLUMSY: f64 = 0.6;

/// Nothing to prepare today.
pub fn prepare(_layout: &Layout) {}

/// Returns the placeable cell for the trap.
pub fn choose_trap_cell<R: Rng + ?Sized>(
    view: &GameView,
    seat: Seat,
    level: Level,
    rng: &mut R,
) -> Cell {
    view.layout
        .placeable
        .choose_weighted(rng, |&c| trap_weight(view, seat, level, c))
        .copied()
        .unwrap_or_default()
}

/// Chooses what the trap does. Always `Home` in a classic game. In the
/// simulator every kind wins about the same, so each is equally likely. That
/// also gives nothing away.
pub fn choose_trap<R: Rng + ?Sized>(
    view: &GameView,
    _seat: Seat,
    _level: Level,
    rng: &mut R,
) -> TrapKind {
    match view.options.traps {
        Traps::Classic => TrapKind::Home,
        Traps::Mixed => *KINDS.choose(rng).unwrap_or(&TrapKind::Home),
    }
}

/// How much a level likes a trap on `cell`.
fn trap_weight(view: &GameView, seat: Seat, level: Level, cell: Cell) -> f64 {
    let mut opponents = 0.0;
    let mut progress = 0.0;
    let teams = view.options.teams;
    for s in view
        .seats
        .iter()
        .filter(|s| s.seat != seat && !(teams && s.seat % 2 == seat % 2))
    {
        let start = u16::from(s.seat) * u16::from(SIDE_LEN);
        let track = u16::from(TRACK_LEN);
        opponents += 1.0;
        progress += f64::from((u16::from(cell) + track - start % track) % track);
    }
    match level {
        Level::Easy => 1.0,
        Level::Medium => {
            let slides = view.layout.ladders.iter().chain(&view.layout.snakes);
            let traffic = 1.0 + slides.filter(|&&(_, to)| to == cell).count() as f64;
            (traffic * (10.0 * opponents + progress)).max(1.0).powi(3)
        }
        // A trap costs what the
        // token has walked, and catches most tokens at the top of a long
        // ladder. Players avoid snakes, so a snake's tail is a poor place.
        Level::Hard => {
            let climbs = view.layout.ladders.iter().filter(|l| l.1 == cell);
            let climb: f64 = climbs.map(|&(a, b)| f64::from(b) - f64::from(a)).sum();
            let points = progress / f64::max(opponents, 1.0) * (0.07 + 0.02 * climb);
            (points / 1.5).exp()
        }
    }
}

/// `view.legal` must not be empty. Always returns one of its moves.
pub fn choose_move<R: Rng + ?Sized>(
    view: &GameView,
    seat: Seat,
    level: Level,
    rng: &mut R,
) -> Move {
    let Some(&fallback) = view.legal.first() else {
        return Move { token: 0 };
    };
    let Some(die) = view.die else {
        return fallback;
    };
    let steps: Vec<(Move, Step)> = view
        .legal
        .iter()
        .filter_map(|&mv| Some((mv, model::step(view, seat, mv.token, die)?)))
        .collect();

    let picked = match level {
        Level::Easy => {
            let eases_off = ahead_of_partner(view, seat) && rng.random_bool(EASY_TEAM_CLUMSY);
            if eases_off || (is_leader(view, seat) && rng.random_bool(EASY_CLUMSY)) {
                best(steps.iter().map(|(mv, s)| {
                    let noise = rng.random_range(-2.0..2.0);
                    (*mv, clumsy_score(s) + noise)
                }))
            } else {
                steps
                    .choose_weighted(rng, |(_, s)| easy_weight(s))
                    .ok()
                    .map(|&(mv, _)| mv)
            }
        }
        Level::Medium => best(
            steps
                .iter()
                .map(|(mv, s)| (*mv, medium::score(view, seat, s))),
        ),
        Level::Hard => best(
            steps
                .iter()
                .map(|(mv, s)| (*mv, hard::score(view, seat, s))),
        ),
    };
    picked.unwrap_or(fallback)
}

fn best(scored: impl Iterator<Item = (Move, f32)>) -> Option<Move> {
    scored.max_by(|a, b| a.1.total_cmp(&b.1)).map(|(mv, _)| mv)
}

/// Whether the seat has more total progress than every rival.
fn is_leader(view: &GameView, seat: Seat) -> bool {
    view.seats
        .iter()
        .filter(|s| !model::same_side(view, seat, s.seat))
        .all(|s| race::total(view, seat) > race::total(view, s.seat))
}

/// Whether `seat` has walked further than its partner. Always false without
/// teams.
fn ahead_of_partner(view: &GameView, seat: Seat) -> bool {
    view.options.teams && race::total(view, seat) > race::total(view, (seat + 2) % 4)
}

/// Mostly random, with a light preference for progress.
fn easy_weight(s: &Step) -> f32 {
    let gain = f32::from(s.to - s.from).clamp(-6.0, 9.0);
    let mut w = 1.0 + 0.15 * gain;
    if s.home || s.captures > 0 {
        w += 1.0;
    }
    w.max(0.05)
}

/// What a hesitant player does: short steps, and no eye for captures, ladders,
/// snakes or traps. It never misses a home move, so games still end.
fn clumsy_score(s: &Step) -> f32 {
    let mut score = -f32::from(s.to - s.from);
    if s.home {
        score += 20.0;
    }
    if s.captures > 0 {
        score -= 6.0;
    }
    score
}
