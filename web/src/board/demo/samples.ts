import type { GameView, Layout, Options, Seat, SeatView } from '../../net/protocol';

const each = (offsets: number[]) => [0, 1, 2, 3].flatMap((s) => offsets.map((o) => s * 13 + o));
const pairs = (list: [number, number][]) =>
  [0, 1, 2, 3].flatMap((s) => list.map(([a, b]) => [s * 13 + a, s * 13 + b] as [number, number]));

export const layoutOf = (ladder: [number, number], snake: [number, number], placeable: number[]): Layout => ({
  ladders: pairs([ladder]), snakes: pairs([snake]), safe: each([0, 8]), placeable: each(placeable),
});
export const LAYOUT = layoutOf([2, 9], [12, 5], [5, 7, 9, 11]);
/** The daily boards. A test compares them with the engine. */
export const DAILY = [
  LAYOUT,
  layoutOf([3, 7], [10, 1], [1, 5, 7, 11]),
  layoutOf([1, 7], [12, 5], [4, 5, 7, 10]),
  layoutOf([1, 9], [7, 3], [3, 5, 9, 11]),
  layoutOf([2, 10], [12, 6], [4, 6, 10, 11]),
  layoutOf([1, 10], [12, 7], [3, 5, 7, 10]),
];
const CLASSIC: Options = { length: 'normal', teams: false, traps: 'classic', pieces: 2 };
export const NAMES: Record<Seat, string> = { 0: 'Robin', 1: 'Milo', 2: 'Bot Hazel', 3: 'Maximiliana' };

const seats = (...tokens: number[][]): SeatView[] => tokens.map((t, seat) => ({ seat, placed: true, armed: true, traps: 1, tokens: t }));

const play: GameView = {
  phase: 'rolling',
  layout: LAYOUT,
  seats: seats([16, -1], [22, 5], [-1, -1], [3, 53]),
  turn: 0, die: null, legal: [], rolls_used: 0, ranking: [],
  options: CLASSIC, winners: [], frozen: [], rolls_total: 0, traps_each: 1, unsprung: [],
};

const moving = (view: GameView, die: number, legal: number[]): GameView =>
  ({ ...view, phase: 'moving', die, rolls_used: 1, legal: legal.map((token) => ({ token })) });

const placing = (view: GameView): GameView => ({
  ...view, phase: 'placing', seats: view.seats.map((s) => ({ ...s, placed: false, armed: false, traps: 0, tokens: s.tokens.map((_, i) => (i ? -1 : 0)) })),
});

// Four players with four tokens each: yards, stacks, home.
const four: GameView = { ...play, options: { ...CLASSIC, pieces: 4 }, seats: seats([9, -1, -1, -1], [8, 8, 30, 52], [47, 47, 47, 47], [56, 56, 56, 56]) };
const yards: GameView = { ...play, options: { ...CLASSIC, pieces: 3 }, seats: seats([-1, -1, -1], [56, 56, 56], [20, 20, 20], [-1, -1, 7]) };

export const STATES: Record<string, GameView> = {
  play,
  moving: moving({ ...play, seats: seats([9, -1], [22, 5], [-1, -1], [3, 53]) }, 6, [0, 1]),
  // a ladder ahead, and both tokens on one cell
  slide: moving({ ...play, seats: seats([0, 0], [22, 5], [-1, -1], [3, 53]) }, 2, [0, 1]),
  // eight tokens on one safe cell
  full: { ...play, seats: seats([21, 21], [8, 8], [47, 47], [56, 34]) },
  four,
  fourMoving: moving(four, 6, [0, 1, 2, 3]),
  yards,
  placing: placing(play),
  fourPlacing: placing(four),
  duo: { ...play, seats: [play.seats[0]!, play.seats[2]!] },
  // trap types, with a frozen player
  mixed: { ...play, options: { ...CLASSIC, traps: 'mixed' }, frozen: [3] },
  teams: { ...play, options: { ...CLASSIC, teams: true, traps: 'mixed' } },
  ...Object.fromEntries(DAILY.map((layout, i) => [`daily${i}`, { ...play, layout, seats: seats([14, -1]) }])),
};
