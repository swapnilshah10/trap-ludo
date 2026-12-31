// HTTP contract under /api, same origin, JSON. Rust side: crates/accounts.
// Every POST, PATCH and DELETE needs the header `X-Trap-Ludo: 1`.
// Cookies are HttpOnly, so scripts never see a session or guest id.

export type Level = 'easy' | 'medium' | 'hard';

export interface User { name: string; picture: string | null; since: string }

// GET /api/me. Also sets the guest cookie when there is none.
export interface Me {
  user: User | null;
  google_client_id: string | null; // null = sign-in is not available
  saving: boolean; // false = no database, nothing is stored
}

// POST /api/auth/google { credential } -> Me. Links this browser's guest games to the account.
// POST /api/auth/logout -> Me
// PATCH /api/me { name } -> Me
// DELETE /api/me -> 204. Deletes the account, sessions and personal data; finished games stay without a link to the person.

export interface Tally { games: number; wins: number }

// GET /api/me/stats. Works for guests too (this browser's games).
export interface Stats {
  total: Tally;
  vs_people: Tally; // at least one other human
  vs_bots: Record<Level, Tally>; // only bots of this level as opponents
  current_streak: number;
  best_streak: number;
  traps_landed: number; // opponents caught by my real trap
  bluffs_called: number; // times I stepped on a fake
  times_trapped: number;
  captures: number;
  times_captured: number;
  snakes: number;
  ladders: number;
  play_seconds: number;
  fastest_win_seconds: number | null;
}

export interface HistoryPlayer { seat: number; name: string; bot: Level | null; place: number | null; you: boolean }
export interface HistoryGame {
  id: string;
  ended_at: string; // ISO 8601
  seconds: number;
  finished: boolean;
  won: boolean;
  players: HistoryPlayer[];
  traps_landed: number;
  times_trapped: number;
  captures: number;
}
// GET /api/me/games?before=<id>&limit=20, newest first
export interface HistoryPage { games: HistoryGame[]; next: string | null }

// POST /api/track { events: TrackEvent[] } -> 204. At most 20 per call.
export const TRACK_NAMES = [
  'visit', 'tutorial_start', 'tutorial_step', 'tutorial_finish', 'tutorial_skip', 'guide_open',
  'bot_game_start', 'local_game_start', 'room_create', 'room_join', 'share_tap',
  'game_leave', 'rematch_tap', 'sign_in_tap',
] as const;
export interface TrackEvent {
  name: (typeof TRACK_NAMES)[number];
  value?: string; // at most 24 characters: a step number, a bot level or a share method. Never personal data.
}

export type ApiError = { error: 'bad_request' | 'not_signed_in' | 'bad_token' | 'rate_limited' | 'unavailable' };
