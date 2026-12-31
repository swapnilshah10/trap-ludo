//! A small copy of the public position that a bot can play moves on.
//! It holds chances instead of secrets: nobody but the owner knows a real trap.

use engine::{GameView, HOME, Layout, Progress, Seat, TrapKind, Traps, YARD, cell_of, progress_at};

pub const MAX_SEATS: usize = 4;
pub const KINDS: [TrapKind; 4] = [
    TrapKind::Home,
    TrapKind::Freeze,
    TrapKind::Swap,
    TrapKind::Steal,
];
const LAST_TRACK: Progress = 50;
pub const TRACK: usize = LAST_TRACK as usize + 1;

#[derive(Clone, Copy, Debug)]
pub struct Pos {
    pub tokens: [[Progress; 2]; MAX_SEATS],
    /// `markers[i]` has bit `c` set when player `i` has a marker on cell `c`.
    pub markers: [u64; MAX_SEATS],
    /// Turns each player has lost, by a freeze or by a rival's stolen turn.
    pub delay: [f32; MAX_SEATS],
}

/// What one token move does. A move onto markers has two possible results.
#[derive(Clone, Copy, Debug)]
pub struct Step {
    pub from: Progress,
    /// After a slide, before any trap.
    pub to: Progress,
    pub trap_chance: f32,
    /// Result when no trap fires.
    pub clear: Pos,
    /// Result when a `Home` trap fires. Meaningless when `trap_chance` is 0.
    pub trapped: Pos,
    /// The mover and its token, and who most likely owns the trap.
    who: usize,
    token: usize,
    trapper: usize,
    /// Bonus roll when no trap fires. A `Home` trap always gives one.
    pub bonus: bool,
    pub home: bool,
    pub captures: u8,
    pub captured_progress: f32,
    /// Opponent markers on the final cell.
    pub markers: u8,
}

#[derive(Debug)]
pub struct Model {
    pub players: usize,
    /// Index of the bot in `seats`.
    pub me: usize,
    seats: [Seat; MAX_SEATS],
    /// `slide[i][p]` is where player `i` ends after landing on progress `p`.
    slide: [[Progress; TRACK]; MAX_SEATS],
    safe: u64,
    pub start: Pos,
    /// Seats 0 and 2 against 1 and 3.
    pub teams: bool,
    /// The kind of a trap is unknown.
    mixed: bool,
}

impl Model {
    /// `None` when the view does not describe a game this bot can play.
    pub fn new(view: &GameView, seat: Seat) -> Option<Self> {
        let players = view.seats.len();
        if players > MAX_SEATS {
            return None;
        }
        let me = view.seats.iter().position(|s| s.seat == seat)?;
        let mut seats = [0; MAX_SEATS];
        let mut start = Pos {
            tokens: [[YARD; 2]; MAX_SEATS],
            markers: [0; MAX_SEATS],
            delay: [0.0; MAX_SEATS],
        };
        for (i, s) in view.seats.iter().enumerate() {
            seats[i] = s.seat;
            start.tokens[i] = s.tokens;
            if view.frozen.contains(&s.seat) {
                start.delay[i] = 1.0;
            }
        }
        for m in &view.markers {
            let owner = view.seats.iter().position(|s| s.seat == m.owner)?;
            start.markers[owner] |= bit(m.cell);
        }
        Some(Self {
            players,
            me,
            seats,
            slide: seats.map(|seat| slides(&view.layout, seat)),
            safe: view.layout.safe.iter().fold(0, |acc, &c| acc | bit(c)),
            start,
            teams: view.options.teams,
            mixed: view.options.traps == Traps::Mixed,
        })
    }

    pub fn seat(&self, player: usize) -> Seat {
        self.seats[player]
    }

    /// Partners do not capture or trap each other, and win together.
    pub fn same_side(&self, a: usize, b: usize) -> bool {
        a == b || (self.teams && self.seats[a] % 2 == self.seats[b] % 2)
    }

    fn rivals(&self, who: usize) -> impl Iterator<Item = usize> + '_ {
        (0..self.players).filter(move |&o| !self.same_side(who, o))
    }

    /// Calls `add(share, position, bonus roll)` for each thing that the trap of
    /// a step may do. Shares sum to 1. Nobody knows the kind, not even in a
    /// guess about the bot's own trap, so every kind counts the same.
    pub fn for_each_trap(&self, step: &Step, mut add: impl FnMut(f32, &Pos, bool)) {
        if !self.mixed {
            return add(1.0, &step.trapped, true);
        }
        for kind in KINDS {
            let mut pos = step.trapped;
            let stays = |pos: &mut Pos| pos.tokens[step.who][step.token] = step.to;
            let bonus = match kind {
                TrapKind::Home => true,
                TrapKind::Freeze => {
                    stays(&mut pos);
                    pos.delay[step.who] += 1.0;
                    false
                }
                TrapKind::Swap => match self.swap(&pos, step) {
                    Some((token, owner_to, victim_to)) => {
                        pos.tokens[step.trapper][token] = owner_to;
                        pos.tokens[step.who][step.token] = victim_to;
                        false
                    }
                    None => true,
                },
                TrapKind::Steal if pos.tokens[step.trapper] == [HOME; 2] => true,
                TrapKind::Steal => {
                    stays(&mut pos);
                    pos.delay[step.trapper] -= 1.0;
                    false
                }
            };
            add(1.0 / KINDS.len() as f32, &pos, bonus);
        }
    }

    /// The owner's token of a swap and where both tokens go, by the engine's
    /// rule: the owner moves forward, the victim back, the furthest behind first.
    fn swap(&self, pos: &Pos, step: &Step) -> Option<(usize, Progress, Progress)> {
        let (victim, owner) = (self.seats[step.who], self.seats[step.trapper]);
        let owner_to = progress_at(owner, cell_of(victim, step.to)?)?;
        (0..2)
            .filter_map(|token| {
                let from = pos.tokens[step.trapper][token];
                let victim_to = progress_at(victim, cell_of(owner, from)?)?;
                (owner_to > from && victim_to < step.to).then_some((from, token, victim_to))
            })
            .min()
            .map(|(_, token, victim_to)| (token, owner_to, victim_to))
    }

    /// Moves a token by `pips`, or `None` when that is illegal.
    pub fn step(&self, pos: &Pos, who: usize, token: usize, pips: u8) -> Option<Step> {
        let from = *pos.tokens[who].get(token)?;
        let seat = self.seats[who];
        let landing = advance(from, pips)?;
        let to = *self.slide[who].get(landing as usize).unwrap_or(&landing);
        let cell = cell_of(seat, to);

        let mut clear = *pos;
        clear.tokens[who][token] = to;
        let mut step = Step {
            from,
            to,
            trap_chance: 0.0,
            clear,
            trapped: clear,
            who,
            token,
            trapper: who,
            bonus: pips == 6 || to == HOME,
            home: to == HOME,
            captures: 0,
            captured_progress: 0.0,
            markers: 0,
        };
        let Some(cell) = cell else {
            return Some(step);
        };
        let here = bit(cell);

        // Each owner has exactly one real trap among the markers still down.
        let mut no_trap = 1.0;
        let mut likely = (0.0, who);
        step.trapped.tokens[who][token] = YARD;
        for owner in self.rivals(who) {
            if pos.markers[owner] & here != 0 {
                let chance = 1.0 / pos.markers[owner].count_ones() as f32;
                no_trap *= 1.0 - chance;
                if chance > likely.0 {
                    likely = (chance, owner);
                }
                step.markers += 1;
                step.clear.markers[owner] &= !here;
                step.trapped.markers[owner] &= !here;
            }
        }
        if step.markers > 0 {
            step.trap_chance = 1.0 - no_trap;
            step.trapped.markers[likely.1] = 0;
            step.trapper = likely.1;
        }

        if self.safe & here == 0 {
            for other in self.rivals(who) {
                for t in &mut step.clear.tokens[other] {
                    if cell_of(self.seats[other], *t) == Some(cell) {
                        step.captures += 1;
                        step.captured_progress += f32::from(*t);
                        *t = YARD;
                    }
                }
            }
        }
        step.bonus |= step.captures > 0;
        Some(step)
    }

    /// Whether the bot has more total progress than every rival.
    pub fn is_leader(&self) -> bool {
        let total = |i: usize| self.start.tokens[i].map(i16::from).iter().sum::<i16>();
        self.rivals(self.me).all(|i| total(self.me) > total(i))
    }

    /// Rough number of capture chances against a token on `progress`: each
    /// opponent token up to six cells behind counts 1, up to twelve counts 0.15.
    pub fn threat(&self, pos: &Pos, who: usize, progress: Progress) -> f32 {
        let Some(cell) = cell_of(self.seats[who], progress) else {
            return 0.0;
        };
        if self.safe & bit(cell) != 0 {
            return 0.0;
        }
        let mut threat = 0.0;
        for other in self.rivals(who) {
            for &t in &pos.tokens[other] {
                let Some(behind) = cell_of(self.seats[other], t) else {
                    continue;
                };
                let gap = (cell + engine::TRACK_LEN - behind) % engine::TRACK_LEN;
                // A token about to turn into its home column cannot follow.
                if gap == 0 || t + gap as i8 > LAST_TRACK {
                    continue;
                }
                threat += match gap {
                    1..=6 => 1.0,
                    7..=12 => 0.15,
                    _ => 0.0,
                };
            }
        }
        threat
    }

    /// Chance-weighted opponent markers one die ahead of a token.
    pub fn markers_ahead(&self, pos: &Pos, who: usize, progress: Progress) -> f32 {
        if !(0..LAST_TRACK).contains(&progress) {
            return 0.0;
        }
        let ahead = (1..=6)
            .filter_map(|d| cell_of(self.seats[who], progress + d))
            .fold(0, |acc, c| acc | bit(c));
        self.rivals(who)
            .filter(|&o| pos.markers[o] != 0)
            .map(|o| {
                (pos.markers[o] & ahead).count_ones() as f32 / pos.markers[o].count_ones() as f32
            })
            .sum()
    }
}

/// Final progress for a landing on each track progress of `seat`.
pub fn slides(layout: &Layout, seat: Seat) -> [Progress; TRACK] {
    std::array::from_fn(|p| {
        let p = p as Progress;
        layout.slide(seat, p).map_or(p, |(_, to)| to)
    })
}

/// Dice movement only, without slides.
pub fn advance(from: Progress, pips: u8) -> Option<Progress> {
    match from {
        HOME => None,
        YARD => matches!(pips, 1 | 6).then_some(0),
        _ => Some(from + pips as i8).filter(|&p| p <= HOME),
    }
}

fn bit(cell: u8) -> u64 {
    1u64.checked_shl(u32::from(cell)).unwrap_or(0)
}
