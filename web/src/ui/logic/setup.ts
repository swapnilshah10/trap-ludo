import type { BotLevel, ClientMsg, Seat } from '../../net/protocol';
import type { NewMode } from '../router';

export type Count = 2 | 3 | 4;
export interface Draft { players: Count; bots: number; level: BotLevel; names: string[] }

export const SEATS: Record<Count, Seat[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

// How many seats may be bots. The other people need at least one seat.
export function botRange(mode: NewMode, players: Count): [number, number] {
  if (mode === 'bot') return [players - 1, players - 1];
  return [0, players - 2];
}

export function fitBots(mode: NewMode, draft: Draft): Draft {
  const [min, max] = botRange(mode, draft.players);
  return { ...draft, bots: Math.min(max, Math.max(min, draft.bots)) };
}

export function createMessage(mode: NewMode, draft: Draft): Extract<ClientMsg, { type: 'create' }> {
  const { players, bots, level, names } = draft;
  const people = Array.from({ length: players - bots }, (_, i) => names[i]?.trim() || `Player ${i + 1}`);
  const base = { type: 'create', players, name: people[0]!, bots: Array<BotLevel>(bots).fill(level) } as const;
  return mode === 'local' ? { ...base, mode: 'local', names: people } : { ...base, mode: 'online' };
}
