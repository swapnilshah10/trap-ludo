// Wire contract. Game types mirror crates/engine/src/lib.rs. One JSON object
// per WebSocket text frame, at path /ws. Change both sides together.

export type Seat = number; // 0..3
export type Phase = 'placing' | 'rolling' | 'moving' | 'over';
export type BotLevel = 'easy' | 'medium' | 'hard';

export type TrapKind = 'home' | 'freeze' | 'swap' | 'steal';
export interface Options { length: 'normal' | 'blitz'; teams: boolean; traps: 'classic' | 'mixed'; pieces: 1 | 2 | 3 | 4 } // pieces = tokens per player, default 2

export interface Move { token: number }

export interface Layout {
  ladders: [number, number][]; // [bottom, top]
  snakes: [number, number][]; // [head, tail]
  safe: number[];
  placeable: number[]; // cells where a trap may be hidden
}

// Traps are never in a view before the end, not even your own. Until then a cell
// becomes known only in a `trapped` event.
export interface SeatView { seat: Seat; placed: boolean; armed: boolean; traps: number; tokens: number[] } // traps = how many of theirs are hidden on the board, armed = any; tokens has options.pieces entries

export interface Near { seat: Seat; beside: boolean } // beside = stopped one cell before or after the trap, else moved over it
export interface Unsprung { owner: Seat; cell: number; kind: TrapKind; near: Near | null }

export interface GameView {
  phase: Phase;
  layout: Layout;
  seats: SeatView[];
  turn: Seat;
  die: number | null; // 1..6
  legal: Move[];
  rolls_used: number;
  ranking: Seat[]; // best first; before 'over' only those who have finished, and nobody in teams
  options: Options;
  winners: Seat[]; // filled in 'over'; both partners in teams
  frozen: Seat[]; // these miss their next turn
  rolls_total: number; // rolls by everyone so far; the score of a daily run
  traps_each: number; // how many each player hides: 2 with one token, else 1
  unsprung: Unsprung[]; // traps that never fired; filled in 'over', never in a daily run
}

export type GameEvent =
  | { type: 'placed'; seat: Seat }
  | { type: 'placement_done' }
  | { type: 'turn'; seat: Seat }
  | { type: 'rolled'; seat: Seat; die: number }
  | { type: 'no_move'; seat: Seat }
  | { type: 'moved'; seat: Seat; token: number; from: number; to: number }
  | { type: 'slid'; seat: Seat; token: number; kind: 'snake' | 'ladder'; from: number; to: number }
  | { type: 'trapped'; seat: Seat; token: number; cell: number; owner: Seat; kind: TrapKind } // kind = what really happens; a swap that is not possible is 'home'
  | { type: 'swapped'; seat: Seat; token: number; from: number; to: number; owner: Seat; owner_token: number; owner_from: number; owner_to: number }
  | { type: 'skipped'; seat: Seat } // a frozen player misses this turn
  | { type: 'stolen'; seat: Seat; by: Seat } // the turn of `seat` goes to `by`
  | { type: 'time_up' } // blitz: the last round begins
  | { type: 'captured'; by: Seat; seat: Seat; token: number; cell: number }
  | { type: 'reached_home'; seat: Seat; token: number }
  | { type: 'bonus'; seat: Seat; reason: 'six' | 'capture' | 'home' | 'trapped' }
  | { type: 'finished'; seat: Seat; place: number } // all tokens home; the others play on for the next places
  | { type: 'won'; seat: Seat; seats: Seat[] }; // seats = all winners

export type RoomMode = 'online' | 'local' | 'daily'; // local = pass and play on one screen

export interface Player {
  seat: Seat;
  name: string;
  kind: 'human' | 'bot' | 'open'; // open = free seat in the lobby
  level: BotLevel | null; // bots only
  connected: boolean;
  autopilot: boolean; // a bot is playing for an absent human
  wants_rematch: boolean;
  wins: number; // games won in this room, kept across rematches
}

export interface RoomInfo {
  code: string; // 5 letters, no I, L or O
  mode: RoomMode;
  host: Seat;
  started: boolean;
  options: Options;
  daily: number | null; // number of the daily board
  players: Player[]; // in seat order
}

export const REACTIONS = ['laugh', 'cry', 'angry', 'wow', 'clap', 'oops'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const CHAT_MAX = 120; // characters (Unicode code points), after trimming
export const CHAT_KEEP = 50; // messages a room remembers

export interface ChatLine {
  id: number; // rises by 1 per message in a room
  seat: Seat;
  name: string; // name at the time of writing
  text: string;
}

export type ClientMsg =
  // Creates a room and seats the sender as host in seat 0.
  // online: seats not covered by `bots` stay open. local: `names` fills the human seats.
  | { type: 'create'; mode: RoomMode; players: 2 | 3 | 4; name: string; names?: string[]; bots: BotLevel[]; options?: Options; seats?: Seat[] } // seats: local only, one per player, bots last
  // Stops the clocks and bots while the only person at the table is asked something.
  | { type: 'hold'; on: boolean }
  | { type: 'daily'; name: string } // starts or continues today's run
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; code: string; key: string } // after a reload or lost connection
  | { type: 'leave' }
  // Lobby only. Swaps two seats, open and bot seats included. The host may swap any two,
  // others only their own seat with an open one. Whoever moved gets a new `joined`.
  | { type: 'swap_seats'; a: Seat; b: Seat }
  | { type: 'start' } // host only; open seats become medium bots
  // `seat` is needed in local mode, where one screen plays every human seat.
  // Online, the server ignores it and uses the sender's seat.
  | { type: 'place'; seat?: Seat; cell: number; trap?: TrapKind } // trap: only with mixed traps, default 'home'
  | { type: 'roll'; seat?: Seat }
  | { type: 'move'; seat?: Seat; token: number }
  | { type: 'react'; reaction: Reaction }
  // Online rooms only, in the lobby, the game and the results. Plain text, emoji allowed.
  | { type: 'chat'; text: string }
  | { type: 'rematch' } // starts when every connected human has asked
  | { type: 'ping' };

export type ErrorCode =
  | 'bad_message' | 'room_not_found' | 'room_full' | 'already_started' | 'not_host'
  | 'not_in_room' | 'rate_limited' | 'server_full' | 'bad_key'
  | 'wrong_phase' | 'not_your_turn' | 'already_placed' | 'bad_trap' | 'bad_dice'
  | 'illegal_move' | 'unknown_seat' | 'bad_options' | 'already_played' | 'daily_off';

export type ServerMsg =
  // Reply to create, join and resume. Keep `key` in localStorage; it is the seat's secret.
  // `you` is null in local mode.
  | { type: 'joined'; room: RoomInfo; you: Seat | null; key: string }
  | { type: 'room'; room: RoomInfo } // any lobby, connection or rematch change
  // `events` lead from the previous view to `view`. Empty after a resume.
  // `seq` rises by 1 per update in a room. `ms_left` is the time left for the current step.
  | { type: 'update'; seq: number; events: GameEvent[]; view: GameView; ms_left: number | null; clock_ms: number | null } // clock_ms: blitz time left, 0 in the last round
  | { type: 'reaction'; seat: Seat; reaction: Reaction }
  | { type: 'chat'; line: ChatLine } // sent to everyone, the writer included
  | { type: 'chat_log'; lines: ChatLine[] } // after `joined` in online rooms, oldest first
  | { type: 'left' }
  | { type: 'error'; code: ErrorCode }
  | { type: 'pong' };
