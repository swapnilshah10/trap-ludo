import type { GameView, Layout, MarkerView, Options, Seat, TrapKind } from '../../net/protocol';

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
const CLASSIC: Options = { length: 'normal', teams: false, traps: 'classic' };
export const NAMES: Record<Seat, string> = { 0: 'Robin', 1: 'Milo', 2: 'Bot Hazel', 3: 'Maximiliana' };

const mark = (id: number, cell: number, real: boolean | null = null, kind: TrapKind | null = real ? 'home' : null): MarkerView =>
  ({ id, owner: Math.floor(id / 3), cell, real, kind });

const play: GameView = {
  phase: 'rolling',
  layout: LAYOUT,
  seats: [
    { seat: 0, placed: true, tokens: [16, -1] },
    { seat: 1, placed: true, tokens: [22, 5] },
    { seat: 2, placed: true, tokens: [-1, -1] },
    { seat: 3, placed: true, tokens: [3, 53] },
  ],
  markers: [
    mark(0, 7, false), mark(1, 31, true), mark(2, 44, false),
    mark(3, 20), mark(4, 31), mark(5, 11),
    mark(6, 46), mark(7, 31), mark(8, 48),
    mark(9, 31), mark(10, 33), mark(11, 24),
  ],
  turn: 0, dice: null, legal: [], rolls_used: 0, ranking: [],
  options: CLASSIC, winners: [], frozen: [], rolls_total: 0,
};

export const STATES: Record<string, GameView> = {
  play,
  moving: {
    ...play, phase: 'moving', dice: [6, 4], rolls_used: 1,
    seats: [{ seat: 0, placed: true, tokens: [9, -1] }, ...play.seats.slice(1)],
    legal: [{ token: 0, die: 0 }, { token: 1, die: 0 }, { token: 0, die: 1 }],
  },
  // a ladder ahead, and both tokens on one cell
  slide: {
    ...play, phase: 'moving', dice: [2, 2], rolls_used: 1,
    seats: [{ seat: 0, placed: true, tokens: [10, 10] }, ...play.seats.slice(1)],
    legal: [{ token: 0, die: 0 }, { token: 1, die: 0 }],
  },
  // eight tokens on one safe cell
  full: {
    ...play,
    seats: [
      { seat: 0, placed: true, tokens: [21, 21] }, { seat: 1, placed: true, tokens: [8, 8] },
      { seat: 2, placed: true, tokens: [47, 47] }, { seat: 3, placed: true, tokens: [56, 34] },
    ],
  },
  placing: {
    ...play, phase: 'placing', markers: [],
    seats: play.seats.map((s) => ({ seat: s.seat, placed: false, tokens: [0, -1] as [number, number] })),
  },
  duoMoving: { ...play, phase: 'moving', dice: [6, 4], rolls_used: 1, legal: [{ token: 0, die: 0 }, { token: 1, die: 0 }, { token: 0, die: 1 }], seats: [{ seat: 0, placed: true, tokens: [9, -1] }, play.seats[2]], markers: play.markers.filter((m) => m.owner % 2 === 0) },
  duoPlacing: { ...play, phase: 'placing', markers: [], seats: [0, 2].map((seat) => ({ seat, placed: false, tokens: [0, -1] as [number, number] })) },
  duo: { ...play, seats: [play.seats[0], play.seats[2]], markers: play.markers.filter((m) => m.owner % 2 === 0) },
  // trap types, with a frozen player
  mixed: {
    ...play, options: { ...CLASSIC, traps: 'mixed' }, frozen: [3],
    markers: play.markers.map((m) => (m.id === 1 ? { ...m, real: false, kind: null } : m.id === 0 ? { ...m, real: true, kind: 'freeze' } : m)),
  },
  // freeze, swap and steal capture nobody: rivals share cells
  crowd: {
    ...play, phase: 'moving', dice: [6, 4], options: { ...CLASSIC, traps: 'mixed' },
    legal: [{ token: 0, die: 0 }, { token: 1, die: 0 }],
    seats: [
      { seat: 0, placed: true, tokens: [20, 33] }, { seat: 1, placed: true, tokens: [7, 5] },
      { seat: 2, placed: true, tokens: [46, 7] }, { seat: 3, placed: true, tokens: [46, -1] },
    ],
  },
  // seats 0 and 2 against 1 and 3: seat 0 sees the partner's real flag
  teams: {
    ...play, options: { length: 'normal', teams: true, traps: 'mixed' },
    markers: play.markers.map((m) => (m.id === 1 ? { ...m, kind: 'swap' } : m.owner === 2 ? { ...m, real: m.id === 6, kind: m.id === 6 ? 'steal' : null } : m)),
  },
  teamsPlacing: {
    ...play, phase: 'placing', options: { length: 'normal', teams: true, traps: 'mixed' },
    markers: [mark(6, 46, false), mark(7, 31, true, 'steal'), mark(8, 48, false)],
    seats: play.seats.map((s) => ({ seat: s.seat, placed: s.seat === 2, tokens: [0, -1] as [number, number] })),
  },
  ...Object.fromEntries(DAILY.map((layout, i) => [`daily${i}`, {
    ...play, layout, seats: [{ seat: 0, placed: true, tokens: [14, -1] as [number, number] }],
    markers: [1, 4, 6, 9, 11, 14].map((n, id) => ({ id: id + 6, owner: 2, cell: layout.placeable[n], real: null, kind: null })),
  }])),
};
