// Pure board geometry. Units are cells: the grid is 15 x 15, x to the right and
// y down, and the centre of the top-left cell is (0.5, 0.5).
import type { Layout, Seat } from '../net/protocol';

export interface Pt { x: number; y: number }
export interface Pose extends Pt { s: number } // s = scale of a token

export const GRID = 15;
export const TRACK = 52;
export const SIDE = 13;
export const YARD = -1;
export const HOME = 56;
export const HOME_COLUMN = 51;

// The 13 cells of the bottom-left side in play order, as [column, row].
const SIDE_CELLS: readonly [number, number][] = [
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
];

export const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Quarter turns clockwise from the bottom-left corner to the place where `seat` is drawn. */
export const quarterOf = (seat: Seat, me: Seat | null) => mod(seat - (me ?? 0), 4);

/** Turns a point clockwise around the centre of the board. */
export function turn(p: Pt, quarters: number): Pt {
  let dx = p.x - GRID / 2;
  let dy = p.y - GRID / 2;
  for (let i = mod(quarters, 4); i > 0; i--) [dx, dy] = [-dy, dx];
  return { x: dx + GRID / 2, y: dy + GRID / 2 };
}

/** Centre of a cell given by its offset on the bottom-left side. */
export function sidePoint(offset: number): Pt {
  const [c, r] = SIDE_CELLS[offset];
  return { x: c + 0.5, y: r + 0.5 };
}

export const sideOf = (cell: number) => Math.floor(mod(cell, TRACK) / SIDE);
export const offsetOf = (cell: number) => mod(cell, SIDE);

/** Centre of a track cell. */
export const cellPoint = (cell: number, me: Seat | null): Pt =>
  turn(sidePoint(offsetOf(cell)), quarterOf(sideOf(cell), me));

/** Centre of home column step 0..4, in play order. */
export const columnPoint = (seat: Seat, step: number, me: Seat | null): Pt =>
  turn({ x: 7.5, y: 13.5 - step }, quarterOf(seat, me));

/** Track cell for a progress, or null in the yard, home column or home. */
export const cellOf = (seat: Seat, progress: number): number | null =>
  progress >= 0 && progress < HOME_COLUMN ? mod(SIDE * seat + progress, TRACK) : null;

/** Progress of a seat that stands on a track cell. */
export const progressAt = (seat: Seat, cell: number) => mod(cell - SIDE * seat, TRACK);

// The yard plate sits in the outer corner. The strip between it and the track
// is left free for the snakes and ladders.
export const PLATE = 3.6;
export const platePoint = (seat: Seat, me: Seat | null): Pt =>
  turn({ x: 1.98, y: 13.02 }, quarterOf(seat, me));

export const YARD_SCALE = 1.04;

// Places of the tokens of one seat in its yard and at home, around the middle.
const YARD_SPOTS: [number, number][][] = [
  [[0, 0.22]],
  [[-0.7, 0.22], [0.7, 0.22]],
  [[-0.7, -0.22], [0.7, -0.22], [0, 0.78]],
  [[-0.7, -0.2], [0.7, -0.2], [-0.7, 0.78], [0.7, 0.78]],
];
const HOME_SPOTS: [number, number][][] = [
  [[0, 0]],
  [[-0.42, 0], [0.42, 0]],
  [[-0.6, -0.1], [0, 0.18], [0.6, -0.1]],
  [[-0.72, -0.14], [-0.24, 0.2], [0.24, -0.14], [0.72, 0.2]],
];
const HOME_SCALE = [0.8, 0.72, 0.6, 0.55];

/** Where a token stands when it is alone. Yard and home slots stay upright. */
export function progressPose(seat: Seat, token: number, progress: number, me: Seat | null, pieces = 2): Pose {
  if (progress <= YARD) {
    const p = platePoint(seat, me);
    const [x, y] = YARD_SPOTS[pieces - 1]![token]!;
    return { x: p.x + x, y: p.y + y, s: pieces > 2 ? 0.9 : YARD_SCALE };
  }
  if (progress >= HOME) {
    const [x, y] = HOME_SPOTS[pieces - 1]![token]!;
    const p = turn({ x: 7.5 + x, y: 8.55 + y }, quarterOf(seat, me));
    return { ...p, s: HOME_SCALE[pieces - 1]! };
  }
  const cell = cellOf(seat, progress);
  const p = cell === null ? columnPoint(seat, progress - HOME_COLUMN, me) : cellPoint(cell, me);
  return { ...p, s: 1 };
}

// Offsets for tokens that share a cell. They may spread a little over the edge
// so that every one stays readable.
function spread(n: number): Pose[] {
  if (n <= 1) return [{ x: 0, y: 0, s: 1 }];
  if (n === 2) return [{ x: -0.25, y: 0.08, s: 0.78 }, { x: 0.25, y: -0.08, s: 0.78 }];
  if (n === 3) return [{ x: -0.34, y: -0.26, s: 0.62 }, { x: 0.34, y: -0.26, s: 0.62 }, { x: 0, y: 0.36, s: 0.62 }];
  if (n === 4) return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => ({ x: x * 0.33, y: y * 0.33, s: 0.6 }));
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(a) * 0.62, y: Math.sin(a) * 0.62, s: Math.min(0.6, 3.6 / n) };
  });
}

export const tokenKey = (seat: Seat, token: number) => `${seat}-${token}`;

/** Poses of all tokens. `active` is the token in motion: it takes no part in sharing. */
export function tokenPoses(
  tokens: Record<Seat, readonly number[]>, me: Seat | null, active: string | null = null,
): Map<string, Pose> {
  const out = new Map<string, Pose>();
  const groups = new Map<number, { key: string; pose: Pose }[]>();
  for (const seat of Object.keys(tokens).map(Number)) {
    tokens[seat].forEach((progress, token) => {
      const key = tokenKey(seat, token);
      const pose = progressPose(seat, token, progress, me, tokens[seat]!.length);
      out.set(key, pose);
      if (key === active || progress <= YARD || progress >= HOME) return;
      const place = Math.round(pose.y * 2) * 100 + Math.round(pose.x * 2);
      const group = groups.get(place);
      if (group) group.push({ key, pose });
      else groups.set(place, [{ key, pose }]);
    });
  }
  for (const group of groups.values()) {
    const at = spread(group.length);
    group.forEach(({ key, pose }, i) =>
      out.set(key, { x: pose.x + at[i].x, y: pose.y + at[i].y, s: at[i].s }));
  }
  return out;
}

export interface Destination {
  land: number; // progress after the dice movement
  final: number; // progress after a snake or ladder
  slide: 'snake' | 'ladder' | null;
}

/** Where a legal move ends, before any trap. */
export function destination(seat: Seat, progress: number, pips: number, layout: Layout): Destination {
  const land = progress <= YARD ? 0 : progress + pips;
  const cell = cellOf(seat, land);
  const ladder = cell === null ? undefined : layout.ladders.find(([a]) => a === cell);
  const snake = cell === null ? undefined : layout.snakes.find(([a]) => a === cell);
  const link = ladder ?? snake;
  return {
    land,
    final: link ? progressAt(seat, link[1]) : land,
    slide: ladder ? 'ladder' : snake ? 'snake' : null,
  };
}

/** The candidate nearest to `p`, or null when none lies within `radius`. */
export function nearest<T extends Pt>(p: Pt, items: readonly T[], radius: number): T | null {
  let best: T | null = null;
  let bestD = radius;
  for (const it of items) {
    const d = Math.hypot(it.x - p.x, it.y - p.y);
    if (d <= bestD) { best = it; bestD = d; }
  }
  return best;
}
