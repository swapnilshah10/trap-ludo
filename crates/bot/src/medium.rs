//! Medium bot: a score for a position, from the rolls that every side still
//! needs and the tokens that are in danger.

use engine::{HOME, Seat, YARD, cell_of};

use crate::model::{Model, PIECES, Pos, SEATS, Step};
use crate::race::Race;

/// Weight of the chance that a token is captured before it moves again.
const RISK: f32 = 0.8;
/// Weight of the progress of the rivals.
const RIVAL: f32 = 0.7;
/// Teams need all tokens home but one, so the last one counts for less.
const SPARE: f32 = 0.6;
/// What another roll is worth.
const BONUS: f32 = 0.7;

pub struct Medium<'a> {
    pub model: &'a Model<'a>,
    race: Race,
}

impl<'a> Medium<'a> {
    pub fn new(model: &'a Model<'a>) -> Self {
        Self {
            model,
            race: Race::new(model.layout),
        }
    }

    /// Value of a move of `seat`: the expected score of the position after it.
    pub fn value(&self, seat: usize, s: &Step) -> f32 {
        let bonus = |on: bool| if on { BONUS } else { 0.0 };
        let mut value = self.score(&s.clear, seat) + bonus(s.bonus);
        if self.model.has_won(&s.clear, seat) {
            return 1e6;
        }
        if s.trap_chance > 0.0 {
            let trapped = self.score(&s.trapped, seat) + bonus(true);
            value += s.trap_chance * (trapped - value);
        }
        value
    }

    /// Larger is better for the side of `seat`.
    pub fn score(&self, pos: &Pos, seat: usize) -> f32 {
        let model = self.model;
        let mine = self.side(pos, seat);
        let mut theirs = 0.0;
        let mut weights = 0.0;
        let mut seen = [false; SEATS];
        for o in model.rivals(seat) {
            if seen[o] {
                continue;
            }
            (0..SEATS)
                .filter(|&x| model.same_side(o, x))
                .for_each(|x| seen[x] = true);
            let value = self.side(pos, o);
            // The rival closest to winning counts most.
            let weight = (value / 4.0).exp();
            theirs += weight * value;
            weights += weight;
        }
        mine - RIVAL * theirs / f32::max(weights, f32::MIN_POSITIVE)
    }

    /// Minus the rolls that the side of `seat` still needs, dangers included.
    fn side(&self, pos: &Pos, seat: usize) -> f32 {
        let model = self.model;
        let mut total = 0.0;
        let mut last = 0.0f32;
        for s in (0..SEATS).filter(|&s| model.playing[s] && model.same_side(seat, s)) {
            let tokens: &[_; PIECES] = &pos.tokens[s];
            for &t in &tokens[..model.pieces] {
                let mut left = self.race.left(t);
                if t != HOME && t != YARD {
                    left += RISK * self.danger(pos, s, t) * (self.race.left(YARD) - left);
                }
                total += left;
                last = last.max(left);
            }
        }
        if model.teams {
            total -= (1.0 - SPARE) * last;
        }
        -total
    }

    fn danger(&self, pos: &Pos, seat: usize, progress: i8) -> f32 {
        let Some(cell) = cell_of(seat as Seat, progress) else {
            return 0.0;
        };
        if self.model.layout.is_safe(cell) {
            return 0.0;
        }
        let mut safe = 1.0;
        for other in self.model.rivals(seat) {
            safe *= 1.0 - self.model.hits(pos, other, cell);
        }
        1.0 - safe
    }
}
