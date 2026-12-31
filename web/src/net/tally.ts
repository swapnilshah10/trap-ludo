// Counts of what happened in one game, for the line on the results screen.
import type { GameEvent, Seat, TrapKind } from './protocol';

export type Counts = Record<Seat, number>;

export interface Tally {
  traps: { owner: Seat; victim: Seat; kind: TrapKind }[]; // in order; each owner has one real trap
  fakesHit: Counts; // by the player who stepped on them
  sentBack: Counts; // by victim: sent home by a trap, or knocked out
  snakes: Counts; // by victim
  partial: boolean; // some events were missed after a lost connection
}

export const emptyTally = (): Tally => ({ traps: [], fakesHit: {}, sentBack: {}, snakes: {}, partial: false });

const plusOne = (counts: Counts, seat: Seat): Counts => ({ ...counts, [seat]: (counts[seat] ?? 0) + 1 });

export function addEvents(tally: Tally, events: GameEvent[]): Tally {
  const t = { ...tally };
  let trapped = false;
  for (const e of events) {
    if (e.type === 'trapped') {
      t.traps = [...t.traps, { owner: e.owner, victim: e.seat, kind: e.kind }];
      // Two real traps on one cell still send the token back only once.
      if (e.kind === 'home') {
        if (!trapped) t.sentBack = plusOne(t.sentBack, e.seat);
        trapped = true;
      }
    } else if (e.type === 'bluffed') {
      t.fakesHit = plusOne(t.fakesHit, e.seat);
    } else if (e.type === 'captured') {
      t.sentBack = plusOne(t.sentBack, e.seat);
    } else if (e.type === 'slid' && e.kind === 'snake') {
      t.snakes = plusOne(t.snakes, e.seat);
    }
  }
  return t;
}
