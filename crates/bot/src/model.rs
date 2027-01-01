//! The public position and what one token move does to it.

use engine::{GameView, HOME, Layout, Progress, Seat, YARD, cell_of, progress_at};

pub const SEATS: usize = 4;
pub const PIECES: usize = 4;

/// Tokens of all seats. Seats that do not play have no bit in `Model::playing`.
#[derive(Clone, Copy, Debug)]
pub struct Pos {
    pub tokens: [[Progress; PIECES]; SEATS],
    /// Who still has a trap.
    pub armed: [bool; SEATS],
}

/// What does not change during a turn.
pub struct Model<'a> {
    pub layout: &'a Layout,
    /// Who still plays. Without teams, a player with all tokens home is out.
    pub playing: [bool; SEATS],
    pub pieces: usize,
    pub teams: bool,
    /// `[progress][die - 1]`: where a token on the track ends, or `OUT` when it
    /// cannot move. Looked up very often by the search.
    lands: [[Progress; 6]; HOME as usize],
}

const OUT: Progress = YARD;

/// What a move gives: the position when no trap fires, and the chance that one
/// does.
#[derive(Clone, Copy, Debug)]
pub struct Step {
    /// After a slide.
    pub to: Progress,
    pub captures: u8,
    pub clear: Pos,
    pub bonus: bool,
    pub trapped: Pos,
    pub trap_chance: f32,
}

impl<'a> Model<'a> {
    pub fn new(view: &'a GameView) -> (Self, Pos) {
        let mut playing = [false; SEATS];
        let mut pos = Pos {
            tokens: [[YARD; PIECES]; SEATS],
            armed: [false; SEATS],
        };
        let mut pieces = 0;
        for s in &view.seats {
            let i = usize::from(s.seat) % SEATS;
            playing[i] = view.options.teams || s.tokens.iter().any(|&t| t != HOME);
            pos.armed[i] = s.armed;
            pieces = s.tokens.len().min(PIECES);
            pos.tokens[i][..pieces].copy_from_slice(&s.tokens[..pieces]);
        }
        let model = Self {
            layout: &view.layout,
            playing,
            pieces,
            teams: view.options.teams,
            lands: std::array::from_fn(|t| {
                std::array::from_fn(|die| {
                    // Every side has the same layout, so seat 0 stands for all.
                    let p = t as Progress + die as Progress + 1;
                    if p > HOME {
                        OUT
                    } else {
                        view.layout.slide(0, p).map_or(p, |s| s.1)
                    }
                })
            }),
        };
        (model, pos)
    }

    pub fn same_side(&self, a: usize, b: usize) -> bool {
        a == b || (self.teams && a % 2 == b % 2)
    }

    pub fn rivals(&self, seat: usize) -> impl Iterator<Item = usize> + '_ {
        (0..SEATS).filter(move |&o| self.playing[o] && !self.same_side(seat, o))
    }

    /// The seat that moves after `seat`.
    pub fn next(&self, seat: usize) -> usize {
        (1..=SEATS)
            .map(|k| (seat + k) % SEATS)
            .find(|&s| self.playing[s])
            .unwrap_or(seat)
    }

    /// Whether the side of `seat` has won.
    pub fn has_won(&self, pos: &Pos, seat: usize) -> bool {
        let home = |s: usize| {
            pos.tokens[s][..self.pieces]
                .iter()
                .filter(|&&t| t == HOME)
                .count()
        };
        if !self.teams {
            return home(seat) == self.pieces;
        }
        home(seat) + home((seat + 2) % SEATS) + 1 >= 2 * self.pieces
    }

    /// `None` when the move is illegal.
    pub fn step(&self, pos: &Pos, seat: usize, token: usize, die: u8) -> Option<Step> {
        let from = pos.tokens[seat][token];
        let landing = match from {
            HOME => return None,
            YARD => matches!(die, 1 | 6).then_some(0)?,
            _ => Some(from + die as Progress).filter(|&p| p <= HOME)?,
        };
        let seat8 = seat as Seat;
        let to = self.layout.slide(seat8, landing).map_or(landing, |s| s.1);
        let mut step = Step {
            to,
            captures: 0,
            clear: *pos,
            bonus: die == 6 || to == HOME,
            trapped: *pos,
            trap_chance: 0.0,
        };
        step.clear.tokens[seat][token] = to;
        let Some(cell) = cell_of(seat8, to) else {
            return Some(step);
        };
        if self.layout.placeable.contains(&cell) {
            let mut clear = 1.0;
            // The trap of a player who is out can still fire.
            let spent = (0..SEATS).filter(|&o| pos.armed[o] && !self.same_side(seat, o));
            for (i, o) in spent.enumerate() {
                clear *= 1.0 - 1.0 / self.layout.placeable.len() as f32;
                if i == 0 {
                    step.trapped.armed[o] = false;
                }
            }
            step.trap_chance = 1.0 - clear;
            step.trapped.tokens[seat][token] = YARD;
        }
        if !self.layout.is_safe(cell) {
            for other in self.rivals(seat) {
                for t in &mut step.clear.tokens[other][..self.pieces] {
                    if cell_of(other as Seat, *t) == Some(cell) {
                        *t = YARD;
                        step.captures += 1;
                        step.bonus = true;
                    }
                }
            }
        }
        Some(step)
    }

    /// Chance that one roll of `other` lets it capture on `cell`.
    pub fn hits(&self, pos: &Pos, other: usize, cell: u8) -> f32 {
        let Some(target) = progress_at(other as Seat, cell) else {
            return 0.0;
        };
        let mut faces = 0u8;
        for &t in &pos.tokens[other][..self.pieces] {
            if t == YARD || t == HOME {
                continue;
            }
            for (die, &to) in self.lands[t as usize].iter().enumerate() {
                faces |= u8::from(to == target) << die;
            }
        }
        f32::from(faces.count_ones() as u8) / 6.0
    }
}
