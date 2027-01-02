// The rules of docs/RULES.md for the lesson, so that no server is needed. It
// plays classic games only and follows crates/engine/src/game.rs event by event. It holds no script: the
// steps set up a position, and the referee says what happens next.
import type { GameEvent, GameView, Layout, Move, Seat } from '../net/protocol';

export const YARD = -1;
export const HOME = 56;
export const LAST_TRACK = 50;
export const MAX_ROLLS = 3;

const SIDES = [0, 13, 26, 39];
export const LAYOUT: Layout = {
  ladders: SIDES.flatMap((s): [number, number][] => [[s + 2, s + 9]]),
  snakes: SIDES.flatMap((s): [number, number][] => [[s + 12, s + 5]]),
  safe: SIDES.flatMap((s) => [s, s + 8]),
  placeable: SIDES.flatMap((s) => [5, 7, 9, 11].map((o) => s + o)),
};

// `view` is what the learner may see. `traps` are hidden: they are not in it.
export interface Trap { owner: Seat; cell: number }
export interface Game { view: GameView; traps: readonly Trap[] }
export interface Outcome { events: GameEvent[]; game: Game }

export const cellOf = (seat: Seat, progress: number): number | null =>
  progress >= 0 && progress <= LAST_TRACK ? (13 * seat + progress) % 52 : null;

export const tokensOf = (view: GameView, seat: Seat): number[] =>
  view.seats.find((s) => s.seat === seat)!.tokens;

export function newGame(seats: Seat[]): Game {
  return {
    traps: [],
    view: {
      phase: 'placing', layout: LAYOUT, turn: seats[0]!, die: null, legal: [], rolls_used: 0, ranking: [],
      seats: seats.map((seat) => ({ seat, placed: false, armed: false, traps: 0, tokens: [0, YARD] })),
      options: { length: 'normal', teams: false, traps: 'classic', pieces: 2 }, winners: [], frozen: [], rolls_total: 0, traps_each: 1, unsprung: [],
    },
  };
}

function target(from: number, pips: number): number | null {
  if (from === YARD) return pips === 1 || pips === 6 ? 0 : null;
  return from !== HOME && from + pips <= HOME ? from + pips : null;
}

export const legalMoves = (tokens: number[], die: number): Move[] =>
  tokens.flatMap((from, token) => (target(from, die) === null ? [] : [{ token }]));

const setSeat = (view: GameView, seat: Seat, part: Partial<GameView['seats'][number]>): GameView => ({
  ...view, seats: view.seats.map((s) => (s.seat === seat ? { ...s, ...part } : s)),
});

function passTurn(view: GameView, events: GameEvent[]): GameView {
  const seats = view.seats.map((s) => s.seat);
  const turn = seats.find((s) => s > view.turn) ?? seats[0]!;
  events.push({ type: 'turn', seat: turn });
  return { ...view, phase: 'rolling', turn, die: null, legal: [], rolls_used: 0 };
}

export interface Planting { seat: Seat; cell: number }

/** Hides the traps of the given seats. The game starts when everybody has. */
export function plant(game: Game, plantings: Planting[]): Outcome {
  let { view } = game;
  const events: GameEvent[] = plantings.map(({ seat }) => ({ type: 'placed', seat }));
  for (const { seat } of plantings) view = setSeat(view, seat, { placed: true, armed: true, traps: 1 });
  const ready = view.seats.every((s) => s.placed);
  if (ready) events.push({ type: 'placement_done' }, { type: 'turn', seat: view.turn });
  const traps = plantings.map(({ seat, cell }) => ({ owner: seat, cell }));
  return { events, game: { traps, view: { ...view, phase: ready ? 'rolling' : 'placing' } } };
}

export function roll(game: Game, die: number): Outcome {
  const { view } = game;
  const events: GameEvent[] = [{ type: 'rolled', seat: view.turn, die }];
  const legal = legalMoves(tokensOf(view, view.turn), die);
  let next: GameView = { ...view, phase: 'moving', die, legal, rolls_used: view.rolls_used + 1, rolls_total: view.rolls_total + 1 };
  if (legal.length === 0) {
    events.push({ type: 'no_move', seat: view.turn });
    next = passTurn(next, events);
  }
  return { events, game: { ...game, view: next } };
}

export function play(game: Game, { token }: Move): Outcome {
  let { view, traps } = game;
  const seat = view.turn;
  const pips = view.die;
  if (pips === null || !view.legal.some((m) => m.token === token)) throw new Error('illegal move');
  const tokens = [...tokensOf(view, seat)];
  const from = tokens[token]!;
  let to = target(from, pips)!;
  const events: GameEvent[] = [{ type: 'moved', seat, token, from, to }];

  const landed = cellOf(seat, to);
  const ladder = LAYOUT.ladders.find(([a]) => a === landed);
  const slide = ladder ?? LAYOUT.snakes.find(([a]) => a === landed);
  if (slide) {
    const end = to + slide[1] - slide[0];
    events.push({ type: 'slid', seat, token, kind: ladder ? 'ladder' : 'snake', from: to, to: end });
    to = end;
  }

  const cell = cellOf(seat, to);
  let trapped = false;
  let captured = false;
  if (cell !== null) {
    const hit = traps.filter((x) => x.owner !== seat && x.cell === cell);
    for (const x of hit) {
      events.push({ type: 'trapped', seat, token, cell, owner: x.owner, kind: 'home' });
      view = setSeat(view, x.owner, { armed: false, traps: 0 });
    }
    traps = traps.filter((x) => !hit.includes(x));
    trapped = hit.length > 0;
    if (!trapped && !LAYOUT.safe.includes(cell)) {
      for (const rival of view.seats) {
        if (rival.seat === seat) continue;
        const left = rival.tokens.map((p, i) => {
          if (cellOf(rival.seat, p) !== cell) return p;
          captured = true;
          events.push({ type: 'captured', by: seat, seat: rival.seat, token: i, cell });
          return YARD;
        });
        view = setSeat(view, rival.seat, { tokens: left });
      }
    }
  }
  tokens[token] = trapped ? YARD : to;
  view = setSeat(view, seat, { tokens });
  if (to === HOME) events.push({ type: 'reached_home', seat, token });

  if (tokens.every((p) => p === HOME)) {
    events.push({ type: 'won', seat, seats: [seat] });
    const total = (s: Seat) => tokensOf(view, s).reduce((a, b) => a + b, 0);
    const ranking = view.seats.map((s) => s.seat).sort((a, b) => total(b) - total(a));
    return { events, game: { traps, view: { ...view, phase: 'over', die: null, legal: [], ranking, winners: [seat] } } };
  }
  const reason = trapped ? 'trapped' : to === HOME ? 'home' : captured ? 'capture' : pips === 6 ? 'six' : null;
  if (reason && view.rolls_used < MAX_ROLLS) {
    events.push({ type: 'bonus', seat, reason });
    view = { ...view, phase: 'rolling', die: null, legal: [] };
  } else {
    view = passTurn(view, events);
  }
  return { events, game: { traps, view } };
}
