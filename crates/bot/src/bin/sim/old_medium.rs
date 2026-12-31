//! The Medium bot of the first version, frozen as a baseline. Today's Medium
//! is the Hard bot of that version, unchanged.

use engine::{Cell, GameView, Move, SIDE_LEN, Seat, TRACK_LEN};
use rand::Rng;
use rand::seq::{IndexedRandom, SliceRandom};

use crate::model::{Model, Step};

pub fn place<R: Rng>(view: &GameView, seat: Seat, rng: &mut R) -> ([Cell; 3], u8) {
    let slides = || view.layout.ladders.iter().chain(&view.layout.snakes);
    let weight = |cell: Cell| -> f64 {
        let traffic = 1.0 + slides().filter(|s| s.1 == cell).count() as f64;
        let others = view.seats.iter().filter(|s| s.seat != seat);
        let progress = |s: Seat| (cell + TRACK_LEN - SIDE_LEN * s) % TRACK_LEN;
        traffic
            * others
                .map(|s| 10.0 + f64::from(progress(s.seat)))
                .sum::<f64>()
    };
    let mut pool = view.layout.placeable.clone();
    let mut cells = [0; 3];
    for slot in &mut cells {
        *slot = *pool
            .choose_weighted(rng, |&c| weight(c))
            .expect("enough marker cells");
        pool.retain(|c| c != slot);
    }
    cells.shuffle(rng);
    (cells, rng.random_range(0..3))
}

pub fn play<R: Rng>(view: &GameView, seat: Seat, rng: &mut R) -> Move {
    let model = Model::new(view, seat).expect("a normal game");
    let dice = view.dice.expect("dice are set while moving");
    let scored = view.legal.iter().map(|&mv| {
        let pips = dice[usize::from(mv.die)];
        let step = model
            .step(&model.start, model.me, usize::from(mv.token), pips)
            .expect("a legal move");
        (mv, score(&model, &step) + rng.random_range(-1.0..1.0))
    });
    scored
        .max_by(|a, b| a.1.total_cmp(&b.1))
        .expect("a legal move")
        .0
}

/// One-ply rules of thumb, in units of pips. It fears every unrevealed marker
/// the same, which is what a player who does not count reveals would do.
fn score(model: &Model, s: &Step) -> f32 {
    let me = model.me;
    let from_yard = s.from == engine::YARD;
    let mut score = if from_yard {
        10.0
    } else {
        f32::from(s.to - s.from)
    };
    if s.home {
        score += 12.0;
    } else if s.to > 50 && s.from <= 50 {
        score += 5.0;
    }
    if s.bonus {
        score += 4.0;
    }
    if s.captures > 0 {
        score += 6.0 + 0.7 * s.captured_progress;
    }
    let loss = |p: i8| f32::from(p) + 9.0;
    score += 0.3 * model.threat(&model.start, me, s.from) * loss(s.from);
    score -= 0.3 * model.threat(&s.clear, me, s.to) * loss(s.to);
    if s.markers > 0 {
        score -= loss(s.to) / 3.0;
    }
    score
}
