import type { GameView, Move, RoomInfo, Seat } from '../../net/protocol';

// The seat this screen plays right now, or null while somebody else moves.
export function seatToPlay(room: RoomInfo, you: Seat | null, view: GameView): Seat | null {
  if (view.phase !== 'rolling' && view.phase !== 'moving') return null;
  if (room.mode === 'online') return view.turn === you ? you : null;
  return room.players.find((p) => p.seat === view.turn)?.kind === 'human' ? view.turn : null;
}

export const usableDice = (legal: Move[]): [boolean, boolean] => [legal.some((m) => m.die === 0), legal.some((m) => m.die === 1)];

// With one possible die there is nothing to choose. The token is still tapped.
export function onlyDie(legal: Move[]): number | null {
  const [a, b] = usableDice(legal);
  return a === b ? null : a ? 0 : 1;
}
