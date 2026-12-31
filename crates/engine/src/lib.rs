//! Pure rules of Trap Ludo. No randomness, clock or IO: callers inject dice.
//! Rules: docs/RULES.md. The JSON shape of every type here is mirrored in
//! web/src/net/protocol.ts, so change both together.

mod game;
mod layout;

pub use game::Game;
pub use layout::cell_of;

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
    /// Known only to the owner. `None` for everyone else.
    pub real: Option<bool>,
}

/// Everything one viewer is allowed to know.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameView {
    pub phase: Phase,
    pub layout: Layout,
    pub seats: Vec<SeatView>,
    /// During `Placing` this holds only the viewer's own markers.
    pub markers: Vec<MarkerView>,
    pub turn: Seat,
    /// Set only in `Moving`.
    pub dice: Option<[u8; 2]>,
    /// Moves of the player to move. Empty outside `Moving`.
    pub legal: Vec<Move>,
    /// Rolls already used this turn, 0..=3.
    pub rolls_used: u8,
    /// Best first. Filled only in `Over`.
    pub ranking: Vec<Seat>,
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
    /// One event per real trap on the cell. The token goes to its yard.
    Trapped {
        seat: Seat,
        token: u8,
        cell: Cell,
        owner: Seat,
    },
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
    Won {
        seat: Seat,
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
