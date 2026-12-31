import type { GameView, Layout, MarkerView, Seat } from '../../net/protocol';

const each = (offsets: number[]) => [0, 1, 2, 3].flatMap((s) => offsets.map((o) => s * 13 + o));
const pairs = (list: [number, number][]) =>
  [0, 1, 2, 3].flatMap((s) => list.map(([a, b]) => [s * 13 + a, s * 13 + b] as [number, number]));

export const LAYOUT: Layout = {
  ladders: pairs([[2, 9]]),
  snakes: pairs([[12, 5]]),
  safe: each([0, 8]),
  placeable: each([5, 7, 9, 11]),
};
export const NAMES: Record<Seat, string> = { 0: 'Swati', 1: 'Rustam', 2: 'Bot Bijli', 3: 'Venkateswaran' };

const mark = (id: number, cell: number, real: boolean | null = null): MarkerView =>
  ({ id, owner: Math.floor(id / 3), cell, real });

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
};
