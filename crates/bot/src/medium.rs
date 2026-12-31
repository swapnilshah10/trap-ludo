//! Medium bot: estimate the win chance after a move, looking ahead over the
//! bot's own bonus roll or over one roll of every opponent.

use engine::{GameView, MAX_ROLLS_PER_TURN, YARD};
use std::sync::Arc;

use crate::model::{MAX_SEATS, Model, Pos, Step};
use crate::race::Race;

/// Spread of the race: larger means a lead is worth less.
const SPREAD: f32 = 1.0;
/// Chance that a threatened token is really captured, per opponent in reach.
const CAPTURE_RISK: f32 = 0.16;
/// Chance to step on a marker that is one die ahead, after some dodging.
const MARKER_RISK: f32 = 0.05;

pub struct Medium<'a> {
    model: &'a Model,
    race: Arc<Race>,
}

impl<'a> Medium<'a> {
    pub fn new(model: &'a Model, view: &GameView) -> Self {
        Self {
            model,
            race: Race::of(&view.layout),
        }
    }

    /// Expected win chance of the bot after `step`, made on roll `rolls_used`.
    pub fn value(&self, step: &Step, rolls_used: u8) -> f32 {
        let me = self.model.me;
        let used = usize::from(rolls_used.clamp(1, MAX_ROLLS_PER_TURN));
        self.expect(step, |pos, bonus| {
            if pos.tokens[me] == [engine::HOME; 2] {
                return 1.0;
            }
            if bonus && used < usize::from(MAX_ROLLS_PER_TURN) {
                self.after_roll(pos, me, used + 1)[me]
            } else {
                self.after_opponents(pos)
            }
        })
    }

    fn expect(&self, step: &Step, value: impl Fn(&Pos, bool) -> f32) -> f32 {
        let mut total = 0.0;
        if step.trap_chance < 1.0 {
            total += (1.0 - step.trap_chance) * value(&step.clear, step.bonus);
        }
        if step.trap_chance > 0.0 {
            total += step.trap_chance * value(&step.trapped, true);
        }
        total
    }

    /// Adds up what one roll of each opponent changes on average.
    fn after_opponents(&self, pos: &Pos) -> f32 {
        let me = self.model.me;
        let now = self.chances(pos, None)[me];
        (0..self.model.players)
            .filter(|&o| o != me)
            .map(|o| self.after_roll(pos, o, 1)[me] - now)
            .sum::<f32>()
            + now
    }

    /// Average win chances after `who` rolls once and picks its best move.
    /// `used` counts that roll.
    fn after_roll(&self, pos: &Pos, who: usize, used: usize) -> [f32; MAX_SEATS] {
        let pending =
            |bonus| (bonus && used < usize::from(MAX_ROLLS_PER_TURN)).then_some((who, used));
        // Best result for each face; two dice then take the better face.
        let faces: [Option<[f32; MAX_SEATS]>; 6] = std::array::from_fn(|i| {
            (0..2)
                .filter_map(|t| self.model.step(pos, who, t, i as u8 + 1))
                .map(|s| {
                    let mut mix = [0.0; MAX_SEATS];
                    let mut add = |p: f32, pos: &Pos, bonus| {
                        let c = self.chances(pos, pending(bonus));
                        mix.iter_mut().zip(c).for_each(|(m, c)| *m += p * c);
                    };
                    if s.trap_chance < 1.0 {
                        add(1.0 - s.trap_chance, &s.clear, s.bonus);
                    }
                    if s.trap_chance > 0.0 {
                        add(s.trap_chance, &s.trapped, true);
                    }
                    mix
                })
                .max_by(|a, b| a[who].total_cmp(&b[who]))
        });
        let pass = self.chances(pos, None);
        let mut mean = [0.0; MAX_SEATS];
        for x in &faces {
            for y in &faces {
                let pick = match (x, y) {
                    (Some(x), Some(y)) => {
                        if x[who] >= y[who] {
                            x
                        } else {
                            y
                        }
                    }
                    (Some(z), None) | (None, Some(z)) => z,
                    (None, None) => &pass,
                };
                mean.iter_mut().zip(pick).for_each(|(m, p)| *m += p / 36.0);
            }
        }
        mean
    }

    /// Win chance of every player from the expected turns each still needs.
    /// `pending` names a player who still has a bonus roll this turn.
    fn chances(&self, pos: &Pos, pending: Option<(usize, usize)>) -> [f32; MAX_SEATS] {
        let n = self.model.players;
        let mut turns = [0.0; MAX_SEATS];
        for (i, t) in turns.iter_mut().enumerate().take(n) {
            let tokens = pos.tokens[i];
            let used = pending.filter(|p| p.0 == i).map_or(0, |p| p.1);
            *t = self.race.turns(tokens, used);
            if *t == 0.0 && tokens == [engine::HOME; 2] {
                let mut won = [0.0; MAX_SEATS];
                won[i] = 1.0;
                return won;
            }
            for k in 0..2 {
                let risk = CAPTURE_RISK * self.model.threat(pos, i, tokens[k])
                    + MARKER_RISK * self.model.markers_ahead(pos, i, tokens[k]);
                if risk > 0.0 {
                    let sent_back = self.race.turns([YARD, tokens[1 - k]], 0);
                    *t += risk.min(1.0) * (sent_back - self.race.turns(tokens, 0)).max(0.0);
                }
            }
        }
        let fastest = turns[..n].iter().copied().fold(f32::INFINITY, f32::min);
        let mean = turns[..n].iter().sum::<f32>() / n as f32;
        let scale = SPREAD * (mean + 1.0).sqrt();
        let mut chance = [0.0; MAX_SEATS];
        for i in 0..n {
            chance[i] = ((fastest - turns[i]) / scale).exp();
        }
        let sum: f32 = chance[..n].iter().sum();
        chance.iter_mut().for_each(|c| *c /= sum);
        chance
    }
}
