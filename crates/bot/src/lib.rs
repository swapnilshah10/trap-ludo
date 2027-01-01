//! Bots see only a `GameView`, so they cannot know hidden traps.

mod duel;
mod hard;
mod medium;
mod model;
mod race;

use engine::{
    Cell, GameView, HOME, Layout, Length, Move, SIDE_LEN, Seat, TRACK_LEN, TrapKind, Traps,
};
use medium::Medium;
use model::{Model, Pos, Step};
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

/// Works out the table of Hard for a layout. It takes a few seconds, so a server
/// calls it at start. Without it, Hard searches with the score of Medium.
pub fn prepare(layout: &Layout) {
    duel::prepare(layout);
}

/// Returns the placeable cell for the trap.
pub fn choose_trap_cell<R: Rng + ?Sized>(
    view: &GameView,
    seat: Seat,
    level: Level,
    rng: &mut R,
) -> Cell {
    let visits = race::visits(&view.layout);
    view.layout
        .placeable
        .choose_weighted(rng, |&c| trap_weight(view, seat, level, &visits, c))
        .copied()
        .unwrap_or_default()
}

/// Chooses what the trap does. Always `Home` in a classic game. Every kind is
/// equally likely, so that the choice gives nothing away.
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

/// How much a level likes a trap on `cell`: how often opponents stop there,
/// times the way that they lose. Easy likes the cells that hurt least.
fn trap_weight(view: &GameView, seat: Seat, level: Level, visits: &[f32], cell: Cell) -> f64 {
    let teams = view.options.teams;
    let mut harm = 0.0;
    for s in view
        .seats
        .iter()
        .filter(|s| s.seat != seat && !(teams && s.seat % 2 == seat % 2))
    {
        let start = u16::from(s.seat) * u16::from(SIDE_LEN);
        let track = u16::from(TRACK_LEN);
        let walked = (u16::from(cell) + track - start % track) % track;
        let stops = visits.get(usize::from(walked) + 1).copied().unwrap_or(0.0);
        harm += f64::from(stops) * f64::from(walked * walked + 100);
    }
    let harm = harm.max(0.1);
    match level {
        Level::Easy => harm.powi(-3),
        Level::Medium | Level::Hard => harm.powi(5),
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
    // Nothing to choose.
    if view.legal.len() == 1 {
        return fallback;
    }
    let (model, pos) = Model::new(view);
    let me = usize::from(seat) % model::SEATS;
    let steps: Vec<(Move, Step)> = view
        .legal
        .iter()
        .filter_map(|&mv| Some((mv, model.step(&pos, me, usize::from(mv.token), die)?)))
        .collect();
    let medium = Medium::new(&model);

    let picked = match level {
        Level::Easy => {
            let (clumsily, well) = easy_mix(&model, &pos, me, view.options.length);
            let roll = rng.random::<f32>();
            if roll < clumsily {
                best(steps.iter().map(|(mv, s)| (*mv, clumsy(&medium, me, s))))
            } else if roll < clumsily + well {
                best(steps.iter().map(|(mv, s)| (*mv, medium.value(me, s))))
            } else {
                steps.choose(rng).map(|&(mv, _)| mv)
            }
        }
        Level::Medium => best(steps.iter().map(|(mv, s)| (*mv, medium.value(me, s)))),
        Level::Hard => {
            let two = model.playing == [true, false, true, false];
            let search = |duel: Option<&duel::Duel>| {
                let hard = hard::Hard {
                    medium: Medium::new(&model),
                    duel,
                    me,
                    depth: 1,
                };
                best(
                    steps
                        .iter()
                        .map(|(mv, s)| (*mv, hard.value(s, view.rolls_used))),
                )
            };
            if two && model.pieces == 2 {
                duel::with(&view.layout, |d| search(Some(d))).unwrap_or_else(|| search(None))
            } else {
                search(None)
            }
        }
    };
    picked.unwrap_or(fallback)
}

fn best(scored: impl Iterator<Item = (Move, f32)>) -> Option<Move> {
    scored.max_by(|a, b| a.1.total_cmp(&b.1)).map(|(mv, _)| mv)
}

/// How often Easy takes the move that looks worst to it, and how often the
/// best one. Otherwise it takes any move.
///
/// With more pieces there are more choices, so plain random moves already lose
/// badly, and Easy has to be less clumsy. In teams it is clumsy only while it is
/// ahead of its partner: a new player's Easy partner is mostly behind the
/// player, so this slows the opponents more than the partner.
fn easy_mix(model: &Model, pos: &Pos, seat: usize, length: Length) -> (f32, f32) {
    let total = |s: usize| -> i16 {
        pos.tokens[s][..model.pieces]
            .iter()
            .map(|&t| i16::from(t))
            .sum()
    };
    if model.teams {
        let ahead = total(seat) > total((seat + 2) % model::SEATS);
        return (if ahead { 1.0 } else { 0.0 }, 0.0);
    }
    // Total progress decides blitz, so a clumsy move costs less there.
    if length == Length::Blitz {
        return (0.5, 0.0);
    }
    match model.pieces {
        0..=2 => (0.4, 0.0),
        3 => (0.15, 0.0),
        _ => (0.0, 0.15),
    }
}

/// A clumsy player likes what Medium dislikes. It never misses a home move, so
/// games still end.
fn clumsy(medium: &Medium, seat: usize, s: &Step) -> f32 {
    if s.to == HOME {
        1e6
    } else {
        -medium.value(seat, s)
    }
}
