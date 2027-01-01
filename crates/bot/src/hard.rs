//! Hard bot: a search over the next rolls. With two players and two pieces it
//! ends in the exact win chances; otherwise in the score of Medium.

use engine::MAX_ROLLS_PER_TURN;

use crate::duel::Duel;
use crate::medium::Medium;
use crate::model::{Model, Pos, SEATS, Step};

/// How many score points make a side about three times as likely to win.
const SPREAD: f32 = 4.0;

pub struct Hard<'a> {
    pub medium: Medium<'a>,
    /// Only for two players with two pieces who sit opposite.
    pub duel: Option<&'a Duel>,
    pub me: usize,
    /// Turns of all players to look ahead.
    pub depth: u32,
}

impl<'a> Hard<'a> {
    fn model(&self) -> &'a Model<'a> {
        self.medium.model
    }

    /// Win chance, or score, of the bot after `step` on roll `used`.
    pub fn value(&self, s: &Step, used: u8) -> f32 {
        let used = used.clamp(1, MAX_ROLLS_PER_TURN);
        self.after_step(s, self.me, used, self.depth)
    }

    fn after_step(&self, s: &Step, who: usize, used: u8, depth: u32) -> f32 {
        let mut value = self.after_move(&s.clear, who, used, s.bonus, depth);
        if s.trap_chance > 0.0 {
            let trapped = self.after_move(&s.trapped, who, used, self.duel.is_some(), depth);
            value += s.trap_chance * (trapped - value);
        }
        value
    }

    fn after_move(&self, pos: &Pos, who: usize, used: u8, bonus: bool, depth: u32) -> f32 {
        if self.model().has_won(pos, who) {
            return if self.model().same_side(who, self.me) {
                1.0
            } else {
                0.0
            };
        }
        let cap = if self.duel.is_some() {
            MAX_ROLLS_PER_TURN
        } else {
            2
        };
        if bonus && used < cap {
            return self.before_roll(pos, who, used, depth);
        }
        let next = self.model().next(who);
        if depth == 0 {
            self.leaf(pos, next)
        } else {
            self.before_roll(pos, next, 0, depth - 1)
        }
    }

    /// `who` rolls once and takes the move that is best for its side.
    fn before_roll(&self, pos: &Pos, who: usize, used: u8, depth: u32) -> f32 {
        let model = self.model();
        let friend = model.same_side(who, self.me);
        let used = used + 1;
        let mut sum = 0.0;
        let mut pass = None;
        for die in 1..=6 {
            let mut best: Option<f32> = None;
            for token in 0..model.pieces {
                let t = pos.tokens[who][token];
                // Tokens on the same place give the same move.
                if pos.tokens[who][..token].contains(&t) {
                    continue;
                }
                let Some(s) = model.step(pos, who, token, die) else {
                    continue;
                };
                let value = self.after_step(&s, who, used, depth);
                best =
                    Some(best.map_or(value, |b| if friend { b.max(value) } else { b.min(value) }));
            }
            sum += best.unwrap_or_else(|| {
                *pass.get_or_insert_with(|| self.after_move(pos, who, used, false, depth))
            });
        }
        sum / 6.0
    }

    /// `next` is about to start a turn.
    fn leaf(&self, pos: &Pos, next: usize) -> f32 {
        let Some(duel) = self.duel else {
            let score = self.medium.score(pos, self.me);
            return 1.0 / (1.0 + (-score / SPREAD).exp());
        };
        let pair = |seat: usize| [pos.tokens[seat][0], pos.tokens[seat][1]];
        let other = (self.me + SEATS / 2) % SEATS;
        if next == self.me {
            duel.chance(pair(self.me), pair(other))
        } else {
            1.0 - duel.chance(pair(other), pair(self.me))
        }
    }
}
