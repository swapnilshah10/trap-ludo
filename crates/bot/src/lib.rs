//! Bots see only a `GameView`, so they cannot know hidden traps.

mod duel;
mod hard;
mod medium;
mod model;
mod race;

use engine::{Cell, GameView, Layout, Move, SIDE_LEN, Seat, TRACK_LEN, TrapKind, Traps};
use model::{Model, Step};
use rand::Rng;
use rand::seq::{IndexedRandom, SliceRandom};
use serde::{Deserialize, Serialize};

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

/// Prepares the Hard bot for a layout: about 15 s of one core and 35 MB that
/// stay in memory. Blocks until it is done. Calling it is optional. Without it,
/// the first Hard `choose_markers` starts the work on another thread, and Hard
/// thinks like Medium until the work is done.
pub fn prepare(layout: &Layout) {
    duel::Duels::prepare(layout);
}

/// Returns three different placeable cells and the index of the real trap.
///
/// Better bots pick better cells, but every level draws the real one uniformly
/// from the three. So its position says nothing about which marker is real.
pub fn choose_markers<R: Rng + ?Sized>(
    view: &GameView,
    seat: Seat,
    level: Level,
    rng: &mut R,
) -> ([Cell; 3], u8) {
    match level {
        Level::Easy => {}
        // Solve the race now (about 15 ms, once per layout), so that the first
        // move is as fast as the others.
        Level::Medium => drop(race::Race::of(&view.layout)),
        Level::Hard => {
            race::Race::of(&view.layout);
            duel::Duels::prepare_in_background(&view.layout);
        }
    }
    let mut pool: Vec<(Cell, f64)> = view
        .layout
        .placeable
        .iter()
        .map(|&c| {
            // In teams, two markers of partners on one cell waste one of them.
            let taken = view.markers.iter().any(|m| m.owner != seat && m.cell == c);
            let share = if taken { 0.1 } else { 1.0 };
            (c, share * marker_weight(view, seat, level, c))
        })
        .collect();
    pool.sort_by_key(|&(c, _)| c);
    pool.dedup_by_key(|&mut (c, _)| c);

    let mut cells = [0; 3];
    for slot in &mut cells {
        let Ok(&(cell, _)) = pool.choose_weighted(rng, |&(_, w)| w) else {
            break; // Fewer than three placeable cells: no valid answer exists.
        };
        *slot = cell;
        pool.retain(|&(c, _)| c != cell);
    }
    cells.shuffle(rng);
    (cells, rng.random_range(0..3))
}

/// Chooses what the real trap does. Always `Home` in a classic game. In the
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
        Traps::Mixed => *model::KINDS.choose(rng).unwrap_or(&TrapKind::Home),
    }
}

/// How much a level likes a marker on `cell`.
fn marker_weight(view: &GameView, seat: Seat, level: Level, cell: Cell) -> f64 {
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
        // Fitted to 250,000 games with random markers on the first layout: a trap costs what the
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
        return Move { token: 0, die: 0 };
    };
    let (Some(dice), Some(model)) = (view.dice, Model::new(view, seat)) else {
        return fallback;
    };
    let steps: Vec<(Move, Step)> = view
        .legal
        .iter()
        .filter_map(|&mv| {
            let pips = *dice.get(usize::from(mv.die))?;
            let step = model.step(&model.start, model.me, usize::from(mv.token), pips)?;
            Some((mv, step))
        })
        .collect();

    let picked = match level {
        Level::Easy => {
            let eases_off = ahead_of_partner(view, seat) && rng.random_bool(EASY_TEAM_CLUMSY);
            if eases_off || (model.is_leader() && rng.random_bool(EASY_CLUMSY)) {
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
        Level::Medium => medium_move(&model, view, &steps),
        // The tables know neither teams nor clocks nor other trap kinds.
        Level::Hard if view.options != engine::Options::default() => {
            medium_move(&model, view, &steps)
        }
        Level::Hard => duel::Duels::with(&view.layout, |duels| {
            let eval = hard::Hard::new(&model, duels, view);
            best(
                steps
                    .iter()
                    .map(|(mv, s)| (*mv, eval.value(s, view.rolls_used))),
            )
        })
        .unwrap_or_else(|| medium_move(&model, view, &steps)),
    };
    picked.unwrap_or(fallback)
}

fn medium_move(model: &Model, view: &GameView, steps: &[(Move, Step)]) -> Option<Move> {
    let eval = medium::Medium::new(model, view);
    best(
        steps
            .iter()
            .map(|(mv, s)| (*mv, eval.value(s, view.rolls_used))),
    )
}

fn best(scored: impl Iterator<Item = (Move, f32)>) -> Option<Move> {
    scored.max_by(|a, b| a.1.total_cmp(&b.1)).map(|(mv, _)| mv)
}

/// Whether `seat` has walked further than its partner. Always false without
/// teams.
fn ahead_of_partner(view: &GameView, seat: Seat) -> bool {
    let total = |seat: Seat| -> i16 {
        view.seats
            .iter()
            .filter(|s| s.seat == seat)
            .flat_map(|s| s.tokens.map(i16::from))
            .sum()
    };
    view.options.teams && total(seat) > total((seat + 2) % 4)
}

/// Mostly random, with a light preference for progress.
fn easy_weight(s: &Step) -> f32 {
    let gain = f32::from(s.to - s.from).clamp(-6.0, 9.0);
    let mut w = 1.0 + 0.15 * gain;
    if s.home || s.captured_progress > 0.0 {
        w += 1.0;
    }
    w
}

/// What a hesitant player does: short steps, and no eye for captures, ladders,
/// snakes or markers. It never misses a home move, so games still end.
fn clumsy_score(s: &Step) -> f32 {
    let mut score = -f32::from(s.to - s.from);
    if s.home {
        score += 20.0;
    }
    if s.captures > 0 {
        score -= 6.0;
    }
    if s.markers > 0 {
        score += 3.0;
    }
    score
}
