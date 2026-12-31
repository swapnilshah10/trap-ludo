//! Hard bot: exact two-player win chances for the race and the captures, and a
//! short search over the dice for the markers and everything else nearby.

use engine::{GameView, HOME, MAX_ROLLS_PER_TURN, cell_of};

use crate::duel::Duels;
use crate::model::{MAX_SEATS, Model, Pos, Step};

pub struct Hard<'a> {
    model: &'a Model,
    duels: &'a Duels,
    /// The bot's own real trap. Opponents do not know it, the bot does.
    real: Option<u8>,
    /// Turns of other players and its own to look ahead.
    depth: u32,
}

impl<'a> Hard<'a> {
    pub fn new(model: &'a Model, duels: &'a Duels, view: &GameView) -> Self {
        Self {
            model,
            duels,
            real: view
                .markers
                .iter()
                .find(|m| m.real == Some(true))
                .map(|m| m.cell),
            // One more turn costs about 20 times more and gains nothing
            // measurable with more than two players.
            depth: if model.players == 2 { 2 } else { 1 },
        }
    }

    /// Win chance of the bot after `step`, made on roll `rolls_used`.
    pub fn value(&self, step: &Step, rolls_used: u8) -> f32 {
        let used = rolls_used.clamp(1, MAX_ROLLS_PER_TURN);
        self.outcomes(step, step.trap_chance, |pos, bonus| {
            self.after_move(pos, self.model.me, used, bonus, self.depth)
        })
    }

    fn outcomes(&self, step: &Step, trap: f32, value: impl Fn(&Pos, bool) -> f32) -> f32 {
        let mut total = 0.0;
        if trap < 1.0 {
            total += (1.0 - trap) * value(&step.clear, step.bonus);
        }
        if trap > 0.0 {
            total += trap * value(&step.trapped, true);
        }
        total
    }

    /// The bot's chance after `who` has moved on roll `used` of its turn.
    fn after_move(&self, pos: &Pos, who: usize, used: u8, bonus: bool, depth: u32) -> f32 {
        let me = self.model.me;
        if pos.tokens[who] == [HOME; 2] {
            return if who == me { 1.0 } else { 0.0 };
        }
        if bonus && used < MAX_ROLLS_PER_TURN {
            return self.before_roll(pos, who, used, depth);
        }
        let next = (who + 1) % self.model.players;
        if depth == 0 {
            self.chance(pos, me, next)
        } else {
            self.before_roll(pos, next, 0, depth - 1)
        }
    }

    /// The bot's chance when `who` is about to roll. For each face, `who` moves
    /// the token that looks best to it without looking further ahead.
    fn before_roll(&self, pos: &Pos, who: usize, used: u8, depth: u32) -> f32 {
        let next = (who + 1) % self.model.players;
        let used = used + 1;
        let looks = |step: &Step| {
            self.outcomes(step, step.trap_chance, |pos, bonus| {
                let again = bonus && used < MAX_ROLLS_PER_TURN;
                self.chance(pos, who, if again { who } else { next })
            })
        };
        let mut faces: [(f32, Option<Step>); 6] = std::array::from_fn(|i| {
            (0..2)
                .filter_map(|token| self.model.step(pos, who, token, i as u8 + 1))
                .map(|step| (looks(&step), Some(step)))
                .max_by(|a, b| a.0.total_cmp(&b.0))
                .unwrap_or((f32::NEG_INFINITY, None))
        });
        // The k-th worst face is the better one in 2k + 1 of the 36 rolls.
        faces.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        let mut pass = None;
        let mut sum = 0.0;
        for (k, (_, step)) in (0u8..).zip(&faces) {
            let value = match step {
                Some(step) => {
                    self.outcomes(step, self.true_chance(pos, who, step), |pos, bonus| {
                        self.after_move(pos, who, used, bonus, depth)
                    })
                }
                None => *pass.get_or_insert_with(|| self.after_move(pos, who, used, false, depth)),
            };
            sum += f32::from(2 * k + 1) * value;
        }
        sum / 36.0
    }

    /// Trap chance of a step, using what the bot knows about its own markers.
    fn true_chance(&self, pos: &Pos, who: usize, step: &Step) -> f32 {
        let me = self.model.me;
        let mine = who != me && pos.markers[me] != step.clear.markers[me];
        if !mine {
            step.trap_chance
        } else if self.real.is_some() && self.real == cell_of(self.model.seat(who), step.to) {
            1.0
        } else if self.model.players == 2 {
            0.0
        } else {
            step.trap_chance // Another player's marker may share the cell.
        }
    }

    /// Win chance of `who` when `next` is about to roll. More than two players
    /// are combined from their duels: 1 / (sum of 1 / duel - (players - 2)).
    fn chance(&self, pos: &Pos, who: usize, next: usize) -> f32 {
        let n = self.model.players;
        if pos.tokens[who] == [HOME; 2] {
            return 1.0;
        }
        let wait = |i: usize| (i + n - next) % n;
        let mut sum = 0.0;
        for other in (0..n).filter(|&o| o != who) {
            if pos.tokens[other] == [HOME; 2] {
                return 0.0;
            }
            let duel = if wait(who) < wait(other) {
                self.duel(pos, who, other)
            } else {
                1.0 - self.duel(pos, other, who)
            };
            sum += 1.0 / duel.max(1e-4);
        }
        1.0 / (sum - (n as f32 - 2.0))
    }

    fn duel(&self, pos: &Pos, first: usize, second: usize) -> f32 {
        let seat = |i| usize::from(self.model.seat(i));
        let quarters = (seat(second) + MAX_SEATS - seat(first)) % MAX_SEATS;
        self.duels
            .chance(quarters, pos.tokens[first], pos.tokens[second])
    }
}
