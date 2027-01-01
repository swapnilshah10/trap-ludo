import type { ClientMsg, GameView, Move, RoomInfo, Seat } from '../../net/protocol';

export const ROLL_MS = 600; // after the board has caught up, before the die rolls
export const MOVE_MS = 500; // after the die has been seen, before a forced move

// The seat this screen plays right now, or null while somebody else moves.
export function seatToPlay(room: RoomInfo, you: Seat | null, view: GameView): Seat | null {
  if (view.phase !== 'rolling' && view.phase !== 'moving') return null;
  if (room.mode !== 'local') return view.turn === you ? you : null;
  return room.players.find((p) => p.seat === view.turn)?.kind === 'human' ? view.turn : null;
}

// The move when there is nothing to choose: one legal move, or all of them
// start on the same place.
export function forcedMove(view: GameView): Move | null {
  if (view.phase !== 'moving' || view.legal.length === 0) return null;
  const tokens = view.seats.find((s) => s.seat === view.turn)?.tokens ?? [];
  const places = new Set(view.legal.map((m) => tokens[m.token]));
  return places.size === 1 ? view.legal[0]! : null;
}

export interface AutoStep { msg: Extract<ClientMsg, { type: 'roll' | 'move' }>; ms: number }

// What the app does for the player, and after how long.
export function autoStep(view: GameView, autoRoll: boolean): AutoStep | null {
  if (view.phase === 'rolling') return !autoRoll ? null : { msg: { type: 'roll' }, ms: ROLL_MS };
  const move = forcedMove(view);
  return move ? { msg: { type: 'move', token: move.token }, ms: MOVE_MS } : null;
}
