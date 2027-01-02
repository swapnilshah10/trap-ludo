//! Pure rules of Trap Ludo. No randomness, clock or IO: callers inject dice.
//! Rules: docs/RULES.md. The JSON shape of every type here is mirrored in
//! web/src/net/protocol.ts, so change both together.

mod daily;
mod game;
mod layout;

pub use daily::{Daily, MILO, daily_number, daily_starts_at};
pub use game::Game;
pub use layout::{cell_of, progress_at};

use serde::{Deserialize, Serialize};

pub type Seat = u8;
/// Track cell, 0..=51.
pub type Cell = u8;
/// -1 yard, 0..=50 track, 51..=55 home column, 56 home.
pub type Progress = i8;

pub const TRACK_LEN: u8 = 52;
pub const SIDE_LEN: u8 = 13;
pub const YARD: Progress = -1;
pub const HOME: Progress = 56;
pub const MAX_ROLLS_PER_TURN: u8 = 3;
/// Tokens per player: the fewest, the most and the normal number.
pub const MIN_PIECES: u8 = 1;
pub const MAX_PIECES: u8 = 4;
pub const DEFAULT_PIECES: u8 = 2;

/// With one token there is nothing to choose after the traps are hidden, so
/// each player hides two.
pub const fn traps_each(pieces: u8) -> u8 {
    if pieces == 1 { 2 } else { 1 }
}

/// Board layout. Kept as data so the simulator can compare layouts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Layout {
    /// (bottom, top) cells.
    pub ladders: Vec<(Cell, Cell)>,
    /// (head, tail) cells.
    pub snakes: Vec<(Cell, Cell)>,
    pub safe: Vec<Cell>,
    /// Cells where a trap may be hidden.
    pub placeable: Vec<Cell>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Placing,
    Rolling,
    Moving,
    Over,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Length {
    #[default]
    Normal,
    /// The caller runs the clock and calls [`Game::time_up`].
    Blitz,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Traps {
    /// Every trap is `TrapKind::Home`.
    #[default]
    Classic,
    /// Each player chooses the kind of their trap.
    Mixed,
}

/// Room options. The default is a classic game.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Options {
    pub length: Length,
    /// Seats 0 and 2 against 1 and 3. Needs all four seats.
    pub teams: bool,
    pub traps: Traps,
    /// Tokens per player, 1 to 4. Clients may leave it out.
    #[serde(default = "default_pieces")]
    pub pieces: u8,
}

fn default_pieces() -> u8 {
    DEFAULT_PIECES
}

impl Default for Options {
    fn default() -> Self {
        Self {
            length: Length::default(),
            teams: false,
            traps: Traps::default(),
            pieces: DEFAULT_PIECES,
        }
    }
}

/// What a trap does. Secret until it fires. Only `Home` gives a bonus roll.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrapKind {
    /// The token goes to its yard.
    #[default]
    Home,
    /// The token stays and its player misses the next turn.
    Freeze,
    /// The token changes places with a track token of the owner.
    Swap,
    /// The turn ends and the owner plays a full turn at once.
    Steal,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Move {
    pub token: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeatView {
    pub seat: Seat,
    pub placed: bool,
    /// They still have a trap that has not fired.
    pub armed: bool,
    /// How many of their traps are hidden on the board.
    pub traps: u8,
    /// One entry per piece.
    pub tokens: Vec<Progress>,
}

/// A trap that never fired, shown when the game is over.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Unsprung {
    pub owner: Seat,
    pub cell: Cell,
    pub kind: TrapKind,
    /// The closest that anybody came to it, and the last one if several did.
    pub near: Option<Near>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Near {
    pub seat: Seat,
    /// Stopped on the cell right before or after it. If not, they moved over it.
    pub beside: bool,
}

/// Everything one viewer is allowed to know. It holds no trap before `Over`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameView {
    pub phase: Phase,
    pub layout: Layout,
    pub seats: Vec<SeatView>,
    pub turn: Seat,
    /// Set only in `Moving`.
    pub die: Option<u8>,
    /// Moves of the player to move. Empty outside `Moving`.
    pub legal: Vec<Move>,
    /// Rolls already used this turn, 0..=3.
    pub rolls_used: u8,
    /// Best first. During the game only who has finished, and all seats in
    /// `Over`. In teams it is empty until then, and the winners come first.
    pub ranking: Vec<Seat>,
    pub options: Options,
    /// Filled only in `Over`, in ranking order. Both partners in teams.
    pub winners: Vec<Seat>,
    /// These seats miss their next turn. In seat order.
    pub frozen: Vec<Seat>,
    /// Rolls by everyone so far. This is the score of a daily run.
    pub rolls_total: u32,
    /// How many traps each player hides.
    pub traps_each: u8,
    /// Filled only in `Over`, and never in a daily run: others still play it.
    pub unsprung: Vec<Unsprung>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BonusReason {
    Six,
    Capture,
    Home,
    Trapped,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SlideKind {
    Snake,
    Ladder,
}

/// Public facts, in the order they happened. Never contains a hidden secret,
/// so the same events go to every viewer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Event {
    Placed {
        seat: Seat,
    },
    PlacementDone,
    Turn {
        seat: Seat,
    },
    Rolled {
        seat: Seat,
        die: u8,
    },
    NoMove {
        seat: Seat,
    },
    /// Movement by the die only. A slide or trap follows as its own event.
    Moved {
        seat: Seat,
        token: u8,
        from: Progress,
        to: Progress,
    },
    Slid {
        seat: Seat,
        token: u8,
        kind: SlideKind,
        from: Progress,
        to: Progress,
    },
    /// One event per trap on the cell. `kind` is what really happens, so it
    /// is the same for all of them, and a swap that is not possible is
    /// `Home`. Only with `Home` the token goes to its yard.
    Trapped {
        seat: Seat,
        token: u8,
        cell: Cell,
        owner: Seat,
        kind: TrapKind,
    },
    /// Follows `Trapped` of a swap trap. `seat` goes back
    /// and `owner` goes forward.
    Swapped {
        seat: Seat,
        token: u8,
        from: Progress,
        to: Progress,
        owner: Seat,
        owner_token: u8,
        owner_from: Progress,
        owner_to: Progress,
    },
    /// A frozen player misses this turn.
    Skipped {
        seat: Seat,
    },
    /// The turn of `seat` goes to `by`. `Turn` for `by` follows, or `Skipped`
    /// if `by` is frozen.
    Stolen {
        seat: Seat,
        by: Seat,
    },
    /// Blitz: the round in progress is the last one.
    TimeUp,
    Captured {
        by: Seat,
        seat: Seat,
        token: u8,
        cell: Cell,
    },
    ReachedHome {
        seat: Seat,
        token: u8,
    },
    Bonus {
        seat: Seat,
        reason: BonusReason,
    },
    /// `seat` has all tokens home and takes `place` (1 is the best), and the
    /// others play on for the next places. Not sent when the game ends with it.
    Finished {
        seat: Seat,
        place: u8,
    },
    /// `seat` is the first of the ranking. `seats` holds all winners.
    Won {
        seat: Seat,
        seats: Vec<Seat>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RuleError {
    WrongPhase,
    NotYourTurn,
    AlreadyPlaced,
    BadTrap,
    BadDice,
    IllegalMove,
    UnknownSeat,
    /// The options do not fit the seats, or the call does not fit the options.
    BadOptions,
}

/// Seats used for a player count of 2, 3 or 4.
pub fn seats_for(players: u8) -> &'static [Seat] {
    match players {
        2 => &[0, 2],
        3 => &[0, 1, 2],
        _ => &[0, 1, 2, 3],
    }
}

#[cfg(test)]
mod tests;
