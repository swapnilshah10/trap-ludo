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

/// Board layout. Kept as data so the simulator can compare layouts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Layout {
    /// (bottom, top) cells.
    pub ladders: Vec<(Cell, Cell)>,
    /// (head, tail) cells.
    pub snakes: Vec<(Cell, Cell)>,
    pub safe: Vec<Cell>,
    /// Cells where a marker may be placed.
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
    /// Every real trap is `TrapKind::Home`.
    #[default]
    Classic,
    /// Each player chooses the kind of the real trap.
    Mixed,
}

/// Room options. The default is a classic game.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Options {
    pub length: Length,
    /// Seats 0 and 2 against 1 and 3. Needs all four seats.
    pub teams: bool,
    pub traps: Traps,
}

/// What a real trap does. Secret until it fires. Only `Home` gives a bonus roll.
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

/// `die` is the index (0 or 1) into the rolled dice, not the pips.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Move {
    pub token: u8,
    pub die: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeatView {
    pub seat: Seat,
    pub placed: bool,
    pub tokens: [Progress; 2],
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct MarkerView {
    /// Must not hint at which marker is real: assign ids after sorting by cell.
    pub id: u8,
    pub owner: Seat,
    pub cell: Cell,
    /// Known only to the owner, and to the partner in teams. `None` for
    /// everyone else, and for everyone on a daily board.
    pub real: Option<bool>,
    /// Set only on a real marker that the viewer may know.
    pub kind: Option<TrapKind>,
}

/// Everything one viewer is allowed to know.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameView {
    pub phase: Phase,
    pub layout: Layout,
    pub seats: Vec<SeatView>,
    /// During `Placing` this holds only the viewer's own markers, and the
    /// partner's in teams.
    pub markers: Vec<MarkerView>,
    pub turn: Seat,
    /// Set only in `Moving`.
    pub dice: Option<[u8; 2]>,
    /// Moves of the player to move. Empty outside `Moving`.
    pub legal: Vec<Move>,
    /// Rolls already used this turn, 0..=3.
    pub rolls_used: u8,
    /// Best first. Filled only in `Over`. In teams the winners come first.
    pub ranking: Vec<Seat>,
    pub options: Options,
    /// Filled only in `Over`, in ranking order. Both partners in teams.
    pub winners: Vec<Seat>,
    /// These seats miss their next turn. In seat order.
    pub frozen: Vec<Seat>,
    /// Rolls by everyone so far. This is the score of a daily run.
    pub rolls_total: u32,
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
        dice: [u8; 2],
    },
    NoMove {
        seat: Seat,
    },
    /// Dice movement only. A slide or trap follows as its own event.
    Moved {
        seat: Seat,
        token: u8,
        die: u8,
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
    /// A fake was stepped on.
    Bluffed {
        seat: Seat,
        token: u8,
        cell: Cell,
        owner: Seat,
    },
    /// One event per real trap on the cell. `kind` is what really happens, so
    /// it is the same for all of them, and a swap that is not possible is
    /// `Home`. Only with `Home` the token goes to its yard.
    Trapped {
        seat: Seat,
        token: u8,
        cell: Cell,
        owner: Seat,
        kind: TrapKind,
    },
    /// Follows `Trapped` and `MarkersRemoved` of a swap trap. `seat` goes back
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
    MarkersRemoved {
        ids: Vec<u8>,
    },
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
    BadMarkers,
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
