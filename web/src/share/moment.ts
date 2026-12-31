// Finds the moments of a finished game that are worth a picture. Everything
// said about a game comes from its events.
import type { GameEvent, GameView, RoomInfo, Seat, TrapKind } from '../net/protocol';

/** One entry per update of the current game, oldest first. */
export type GameLog = { events: GameEvent[]; view: GameView }[];

const HOME = 56;
const BEHIND = 25; // steps behind the leader that make a win a comeback
const NEAR = 15; // steps from home that make a trap hurt

export type Moment =
  | { kind: 'trap'; owner: Seat; victim: Seat; trap: TrapKind; toGo: number | null } // toGo: steps the victim had left
  | { kind: 'bluff'; caller: Seat; owner: Seat; times: number }
  | { kind: 'comeback'; winner: Seat; behind: number }
  | { kind: 'team'; winners: Seat[] }
  | { kind: 'win'; winner: Seat };

export interface Game { view: GameView; log: GameLog; you: Seat | null; humans: Seat[] }

export const gameOf = (room: RoomInfo, view: GameView, you: Seat | null, log: GameLog): Game =>
  ({ view, log, you, humans: room.players.filter((p) => p.kind === 'human').map((p) => p.seat) });

export function winnersOf(view: GameView): Seat[] {
  return view.winners.length > 0 ? view.winners : view.ranking.slice(0, 1);
}

const partner = (view: GameView, a: Seat, b: Seat) => view.options.teams && a !== b && (a + b) % 2 === 0;
const progress = (view: GameView, seat: Seat) =>
  (view.seats.find((s) => s.seat === seat)?.tokens ?? []).reduce<number>((sum, t) => sum + Math.max(0, t), 0);

function furthestBehind(log: GameLog, seat: Seat): number {
  let worst = 0;
  for (const { view } of log) {
    if (view.phase === 'placing') continue;
    const best = Math.max(...view.seats.filter((s) => s.seat !== seat).map((s) => progress(view, s.seat)), 0);
    worst = Math.max(worst, best - progress(view, seat));
  }
  return worst;
}

/** Best first, and never empty. */
export function momentsOf({ view, log, you, humans }: Game): Moment[] {
  const found: [score: number, moment: Moment][] = [];
  const winners = winnersOf(view);
  const winner = winners[0] ?? 0;
  const iWon = you !== null && winners.includes(you);
  const mine = (seat: Seat) => you === null || seat === you;

  const calls = new Map<Seat, { owner: Seat; times: number; brave: boolean }>();
  for (const { events } of log) {
    let at: number | null = null; // where the moving token has just landed
    for (const e of events) {
      if (e.type === 'moved' || e.type === 'slid') at = e.to;
      if (e.type === 'trapped' && (mine(e.owner) || mine(e.seat))) {
        const toGo = at === null ? null : HOME - at;
        const score = (mine(e.owner) ? 80 : iWon ? 42 : 56)
          + (isNear(toGo) ? 12 : 0) + (humans.includes(e.seat) && humans.includes(e.owner) ? 3 : 0);
        found.push([score, { kind: 'trap', owner: e.owner, victim: e.seat, trap: e.kind, toGo }]);
      }
      if (e.type === 'bluffed' && mine(e.seat) && !partner(view, e.seat, e.owner)) {
        const before = calls.get(e.seat);
        const brave = at !== null && at >= 35;
        calls.set(e.seat, { owner: e.owner, times: (before?.times ?? 0) + 1, brave: brave || (before?.brave ?? false) });
      }
    }
  }
  for (const [caller, { owner, times, brave }] of calls) {
    found.push([(you === null ? 50 : 60) + 4 * (times - 1) + (brave ? 9 : 0), { kind: 'bluff', caller, owner, times }]);
  }
  if (view.options.teams) {
    found.push([iWon || you === null ? 78 : 30, { kind: 'team', winners }]);
  } else {
    const behind = furthestBehind(log, winner);
    if (behind >= BEHIND && (iWon || you === null)) found.push([Math.min(95, 74 + behind / 2), { kind: 'comeback', winner, behind }]);
    found.push([iWon ? 64 : 30, { kind: 'win', winner }]);
  }
  return found.sort((a, b) => b[0] - a[0]).map(([, m]) => m);
}

export const isNear = (toGo: number | null): toGo is number => toGo !== null && toGo > 0 && toGo <= NEAR;
