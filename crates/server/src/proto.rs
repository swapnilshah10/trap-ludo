//! Wire messages. The source of truth is web/src/net/protocol.ts.

use bot::Level;
use engine::{Event, GameView, Options, RuleError, Seat, TrapKind};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoomMode {
    Online,
    Local,
    /// One player on the board of the day.
    Daily,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlayerKind {
    Human,
    Bot,
    Open,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Player {
    pub seat: Seat,
    pub name: String,
    pub kind: PlayerKind,
    pub level: Option<Level>,
    pub connected: bool,
    pub autopilot: bool,
    pub wants_rematch: bool,
    pub wins: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoomInfo {
    pub code: String,
    pub mode: RoomMode,
    pub host: Seat,
    pub started: bool,
    pub options: Options,
    /// Number of the daily board.
    pub daily: Option<u32>,
    pub players: Vec<Player>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reaction {
    Laugh,
    Cry,
    Angry,
    Wow,
    Clap,
    Oops,
}

/// Unicode code points in a chat message, after cleaning.
pub const CHAT_MAX: usize = 120;
/// Chat messages a room remembers.
pub const CHAT_KEEP: usize = 50;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatLine {
    pub id: u64,
    pub seat: Seat,
    /// Name at the time of writing.
    pub name: String,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMsg {
    Create {
        mode: RoomMode,
        players: u8,
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        names: Option<Vec<String>>,
        bots: Vec<Level>,
        /// Missing in clients from before the options existed.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        options: Option<Options>,
        /// Local rooms only: the seat of each player, in the order of `names`, bots last.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seats: Option<Vec<Seat>>,
    },
    /// Stops the clocks and the bots while the only person at the table is
    /// asked something, and starts them again. Ignored when others wait.
    Hold {
        on: bool,
    },
    Daily {
        name: String,
    },
    Join {
        code: String,
        name: String,
    },
    Resume {
        code: String,
        key: String,
    },
    Leave,
    SwapSeats {
        a: Seat,
        b: Seat,
    },
    Start,
    Place {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seat: Option<Seat>,
        cell: u8,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        trap: Option<TrapKind>,
    },
    Roll {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seat: Option<Seat>,
    },
    Move {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seat: Option<Seat>,
        token: u8,
    },
    React {
        reaction: Reaction,
    },
    Chat {
        text: String,
    },
    Rematch,
    Ping,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    BadMessage,
    RoomNotFound,
    RoomFull,
    AlreadyStarted,
    NotHost,
    NotInRoom,
    RateLimited,
    ServerFull,
    BadKey,
    WrongPhase,
    NotYourTurn,
    AlreadyPlaced,
    BadTrap,
    BadDice,
    IllegalMove,
    UnknownSeat,
    BadOptions,
    AlreadyPlayed,
    DailyOff,
}

impl From<RuleError> for ErrorCode {
    fn from(e: RuleError) -> Self {
        match e {
            RuleError::WrongPhase => Self::WrongPhase,
            RuleError::NotYourTurn => Self::NotYourTurn,
            RuleError::AlreadyPlaced => Self::AlreadyPlaced,
            RuleError::BadTrap => Self::BadTrap,
            RuleError::BadDice => Self::BadDice,
            RuleError::IllegalMove => Self::IllegalMove,
            RuleError::UnknownSeat => Self::UnknownSeat,
            RuleError::BadOptions => Self::BadOptions,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
// A message is encoded at once and never stored, so its size does not matter.
#[allow(clippy::large_enum_variant)]
pub enum ServerMsg {
    Joined {
        room: RoomInfo,
        you: Option<Seat>,
        key: String,
    },
    Room {
        room: RoomInfo,
    },
    Update {
        seq: u64,
        events: Vec<Event>,
        view: GameView,
        ms_left: Option<u64>,
        /// Blitz only.
        clock_ms: Option<u64>,
    },
    Reaction {
        seat: Seat,
        reaction: Reaction,
    },
    Chat {
        line: ChatLine,
    },
    ChatLog {
        lines: Vec<ChatLine>,
    },
    Left,
    Error {
        code: ErrorCode,
    },
    Pong,
}

/// Seats a local room may pick: one for each player, all different. Two
/// players sit across from each other, so that neither has a head start.
pub fn chosen_seats_are_fair(seats: &[Seat], players: u8) -> bool {
    let distinct = seats
        .iter()
        .enumerate()
        .all(|(i, s)| *s < 4 && !seats[..i].contains(s));
    seats.len() == usize::from(players)
        && distinct
        && (players != 2 || seats[0].abs_diff(seats[1]) == 2)
}
