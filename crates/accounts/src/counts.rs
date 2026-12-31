//! What happened to one seat, counted from the events of a game.

use engine::{Event, Progress, Seat, SlideKind, TrapKind, YARD};

#[derive(Debug, PartialEq, Eq)]
pub struct Counts {
    pub rolls: i32,
    /// Single dice that showed a 6.
    pub sixes: i32,
    /// Opponents caught by this seat's real trap.
    pub traps_landed: i32,
    /// Two real traps on one cell catch a token once.
    pub times_trapped: i32,
    /// Moves that ended on fakes only: the bluff was called.
    pub fakes: i32,
    pub captures: i32,
    pub times_captured: i32,
    pub snakes: i32,
    pub ladders: i32,
    pub bonus_rolls: i32,
    /// How often the trap of each seat caught this one.
    pub trapped_by: [i32; 4],
    tokens: [Progress; 2],
}

impl Counts {
    /// The engine ranks by the same sum: -1 for a token in the yard, 56 at home.
    pub fn progress(&self) -> i16 {
        self.tokens.iter().map(|&t| i16::from(t)).sum()
    }

    fn set_token(&mut self, token: u8, to: Progress) {
        if let Some(t) = self.tokens.get_mut(usize::from(token)) {
            *t = to;
        }
    }
}

pub fn count<'a>(me: Seat, events: impl Iterator<Item = &'a Event>) -> Counts {
    let mut c = Counts {
        rolls: 0,
        sixes: 0,
        traps_landed: 0,
        times_trapped: 0,
        fakes: 0,
        captures: 0,
        times_captured: 0,
        snakes: 0,
        ladders: 0,
        bonus_rolls: 0,
        trapped_by: [0; 4],
        tokens: [0, YARD],
    };
    // One landing can give several of these in a row: fakes first, then traps.
    let mut after_fake = false;
    let mut after_trap = false;
    for event in events {
        match *event {
            Event::Rolled { seat, dice } if seat == me => {
                c.rolls += 1;
                c.sixes += dice.iter().map(|&d| i32::from(d == 6)).sum::<i32>();
            }
            Event::Moved {
                seat, token, to, ..
            } if seat == me => c.set_token(token, to),
            Event::Slid {
                seat,
                token,
                kind,
                to,
                ..
            } if seat == me => {
                c.set_token(token, to);
                match kind {
                    SlideKind::Snake => c.snakes += 1,
                    SlideKind::Ladder => c.ladders += 1,
                }
            }
            Event::Bluffed { seat, .. } if seat == me && !after_fake => c.fakes += 1,
            Event::Trapped {
                seat,
                token,
                owner,
                kind,
                ..
            } => {
                c.traps_landed += i32::from(owner == me);
                if seat == me
                    && let Some(n) = c.trapped_by.get_mut(usize::from(owner))
                {
                    *n += 1;
                }
                if seat == me && !after_trap {
                    c.times_trapped += 1;
                    c.fakes -= i32::from(after_fake);
                    if kind == TrapKind::Home {
                        c.set_token(token, YARD);
                    }
                }
            }
            Event::Swapped {
                seat,
                token,
                to,
                owner,
                owner_token,
                owner_to,
                ..
            } => {
                if seat == me {
                    c.set_token(token, to);
                } else if owner == me {
                    c.set_token(owner_token, owner_to);
                }
            }
            Event::Captured {
                by, seat, token, ..
            } => {
                c.captures += i32::from(by == me);
                if seat == me {
                    c.times_captured += 1;
                    c.set_token(token, YARD);
                }
            }
            Event::Bonus { seat, .. } if seat == me => c.bonus_rolls += 1,
            _ => {}
        }
        after_fake = matches!(event, Event::Bluffed { .. });
        after_trap = matches!(event, Event::Trapped { .. });
    }
    c
}
