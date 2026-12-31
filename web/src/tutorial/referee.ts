// The rules of docs/RULES.md for the lesson, so that no server is needed. It
// plays classic games only and follows crates/engine/src/game.rs event by event. It holds no script: the
// steps set up a position, and the referee says what happens next.
import type { GameEvent, GameView, Layout, MarkerView, Move, Seat } from '../net/protocol';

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

// `view` is what the learner may see. `traps` holds the ids of all real markers.
export interface Game { view: GameView; traps: readonly number[] }
export interface Outcome { events: GameEvent[]; game: Game }

export const cellOf = (seat: Seat, progress: number): number | null =>
  progress >= 0 && progress <= LAST_TRACK ? (13 * seat + progress) % 52 : null;

export const tokensOf = (view: GameView, seat: Seat): [number, number] =>
  view.seats.find((s) => s.seat === seat)!.tokens;

export function newGame(seats: Seat[]): Game {
  return {
    traps: [],
    view: {
      phase: 'placing', layout: LAYOUT, turn: seats[0]!, dice: null, legal: [], rolls_used: 0, ranking: [],
      seats: seats.map((seat) => ({ seat, placed: false, tokens: [0, YARD] })),
      markers: [], options: { length: 'normal', teams: false, traps: 'classic' }, winners: [], frozen: [], rolls_total: 0,
    },
  };
}

function target(from: number, pips: number): number | null {
  if (from === YARD) return pips === 1 || pips === 6 ? 0 : null;
  return from !== HOME && from + pips <= HOME ? from + pips : null;
}

export function legalMoves(tokens: [number, number], dice: [number, number]): Move[] {
  const dies = dice[0] === dice[1] ? [0] : [0, 1];
  return [0, 1].flatMap((token) =>
    dies.filter((die) => target(tokens[token]!, dice[die]!) !== null).map((die) => ({ token, die })));
}

const setTokens = (view: GameView, seat: Seat, tokens: [number, number]): GameView => ({
  ...view, seats: view.seats.map((s) => (s.seat === seat ? { ...s, tokens } : s)),
});

function passTurn(view: GameView, events: GameEvent[]): GameView {
  const seats = view.seats.map((s) => s.seat);
  const turn = seats.find((s) => s > view.turn) ?? seats[0]!;
  events.push({ type: 'turn', seat: turn });
  return { ...view, phase: 'rolling', turn, dice: null, legal: [], rolls_used: 0 };
}

export interface Planting { seat: Seat; cells: readonly number[]; real: number } // real = one of `cells`

/** Plants for the given seats. The game starts when everybody has; until then `viewer` sees only its own flags. */
export function plant(game: Game, plantings: Planting[], viewer: Seat): Outcome {
  const { view } = game;
  const traps: number[] = [];
  const planted = plantings.flatMap(({ seat, cells, real }) =>
    [...cells].sort((a, b) => a - b).map((cell, rank): MarkerView => {
      const id = seat * 3 + rank;
      if (cell === real) traps.push(id);
      const mine = seat === viewer;
      return { id, owner: seat, cell, real: mine ? cell === real : null, kind: mine && cell === real ? 'home' : null };
    })).sort((a, b) => a.id - b.id);
  const seats = view.seats.map((s) => ({ ...s, placed: plantings.some((p) => p.seat === s.seat) }));
  const ready = seats.every((s) => s.placed);
  const events: GameEvent[] = plantings.map(({ seat }) => ({ type: 'placed', seat }));
  if (ready) events.push({ type: 'placement_done' }, { type: 'turn', seat: view.turn });
  const markers = ready ? planted : planted.filter((m) => m.owner === viewer);
  return { events, game: { traps, view: { ...view, phase: ready ? 'rolling' : 'placing', markers, seats } } };
}

export function roll(game: Game, dice: [number, number]): Outcome {
  const { view } = game;
  const events: GameEvent[] = [{ type: 'rolled', seat: view.turn, dice }];
  const legal = legalMoves(tokensOf(view, view.turn), dice);
  let next: GameView = { ...view, phase: 'moving', dice, legal, rolls_used: view.rolls_used + 1, rolls_total: view.rolls_total + 1 };
  if (legal.length === 0) {
    events.push({ type: 'no_move', seat: view.turn });
    next = passTurn(next, events);
  }
  return { events, game: { ...game, view: next } };
}

export function play(game: Game, move: Move): Outcome {
  let { view } = game;
  const seat = view.turn;
  const { token, die } = move;
  if (!view.dice || !view.legal.some((m) => m.token === token && m.die === die)) throw new Error('illegal move');
  const pips = view.dice[die]!;
  const tokens: [number, number] = [...tokensOf(view, seat)];
  const from = tokens[token]!;
  let to = target(from, pips)!;
  const events: GameEvent[] = [{ type: 'moved', seat, token, die, from, to }];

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
    const hit = view.markers.filter((m) => m.owner !== seat && m.cell === cell);
    const real = hit.filter((m) => game.traps.includes(m.id));
    for (const m of hit) if (!real.includes(m)) events.push({ type: 'bluffed', seat, token, cell, owner: m.owner });
    for (const m of real) events.push({ type: 'trapped', seat, token, cell, owner: m.owner, kind: 'home' });
    const gone = view.markers.filter((m) => hit.includes(m) || real.some((r) => r.owner === m.owner));
    if (gone.length > 0) {
      events.push({ type: 'markers_removed', ids: gone.map((m) => m.id) });
      view = { ...view, markers: view.markers.filter((m) => !gone.includes(m)) };
    }
    trapped = real.length > 0;
    if (!trapped && !LAYOUT.safe.includes(cell)) {
      for (const rival of view.seats) {
        if (rival.seat === seat) continue;
        const left = rival.tokens.map((p, i) => {
          if (cellOf(rival.seat, p) !== cell) return p;
          captured = true;
          events.push({ type: 'captured', by: seat, seat: rival.seat, token: i, cell });
          return YARD;
        }) as [number, number];
        view = setTokens(view, rival.seat, left);
      }
    }
  }
  tokens[token] = trapped ? YARD : to;
  view = setTokens(view, seat, tokens);
  if (to === HOME) events.push({ type: 'reached_home', seat, token });

  if (tokens.every((p) => p === HOME)) {
    events.push({ type: 'won', seat, seats: [seat] });
    const total = (s: Seat) => tokensOf(view, s)[0] + tokensOf(view, s)[1];
    const ranking = view.seats.map((s) => s.seat).sort((a, b) => total(b) - total(a));
    return { events, game: { ...game, view: { ...view, phase: 'over', dice: null, legal: [], ranking, winners: [seat] } } };
  }
  const reason = trapped ? 'trapped' : to === HOME ? 'home' : captured ? 'capture' : pips === 6 ? 'six' : null;
  if (reason && view.rolls_used < MAX_ROLLS) {
    events.push({ type: 'bonus', seat, reason });
    view = { ...view, phase: 'rolling', dice: null, legal: [] };
  } else {
    view = passTurn(view, events);
  }
  return { events, game: { ...game, view } };
}
