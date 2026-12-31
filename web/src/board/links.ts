// Curves of the snakes and ladders. The art and the slide animation use the
// same points, so a token really follows the body it slides along.
import type { Seat } from '../net/protocol';
import { type Pt, offsetOf, quarterOf, sideOf, sidePoint, turn } from './geometry';

// Hand-placed waypoints for the standard and the daily layouts, in the frame of the
// bottom-left side: "from offset > to offset". They bend over the free strip
// next to the yard plate. Any other link gets a generic curve.
const WAYPOINTS: Record<string, [number, number][]> = {
  // The ladder leans across the yard corner, the snake keeps to the inner side
  // along the neighbour's home column, so the two never meet.
  '2>9': [[4.1, 10.45], [2.35, 9.5]],
  '12>5': [[1.25, 7.2], [2.15, 7.68], [3.1, 7.36], [4.05, 7.5], [4.9, 7.8]],
  // daily boards
  '3>7': [[4.85, 9.6]],
  '10>1': [[1.45, 9.55], [3, 10], [4.35, 10.55], [5.35, 11.75]],
  '1>7': [[4.75, 10.65]],
  '1>9': [[5.05, 11.05], [3, 10]],
  '7>3': [[4.15, 9.3], [5.05, 9.35], [5.6, 10.1]],
  '2>10': [[4.2, 10.6], [1.9, 9.7]],
  '12>6': [[1.25, 7.2], [2.1, 7.66], [3, 7.38], [3.85, 7.72]],
  '1>10': [[4.45, 10.75], [2.1, 9.7]],
  '12>7': [[1.15, 7.2], [1.95, 7.64], [2.75, 7.5]],
};

function fallback(a: Pt, b: Pt, wavy: boolean): Pt[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const at = (t: number, off: number) =>
    ({ x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off });
  return wavy ? [at(0.25, 0.4), at(0.5, 0), at(0.75, -0.4)] : [];
}

/** Catmull-Rom through all points, resampled at equal distances. */
export function smooth(points: readonly Pt[], step = 0.12): Pt[] {
  const dense: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      dense.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  dense.push(points[points.length - 1]);
  const lengths = [0];
  for (let i = 1; i < dense.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  }
  const total = lengths[lengths.length - 1];
  const n = Math.max(2, Math.round(total / step));
  const out: Pt[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const want = (total * i) / n;
    while (j < dense.length - 2 && lengths[j + 1] < want) j++;
    const seg = lengths[j + 1] - lengths[j] || 1;
    const t = Math.min(1, Math.max(0, (want - lengths[j]) / seg));
    out.push({ x: dense[j].x + (dense[j + 1].x - dense[j].x) * t, y: dense[j].y + (dense[j + 1].y - dense[j].y) * t });
  }
  return out;
}

/** Points from the trigger cell (snake head, ladder bottom) to the other end. */
export function linkPath(from: number, to: number, kind: 'snake' | 'ladder', me: Seat | null): Pt[] {
  const side = sideOf(from);
  const q = quarterOf(side, me);
  if (sideOf(to) === side) {
    const a = sidePoint(offsetOf(from));
    const b = sidePoint(offsetOf(to));
    const known = WAYPOINTS[`${offsetOf(from)}>${offsetOf(to)}`];
    const mid = known ? known.map(([x, y]) => ({ x, y })) : fallback(a, b, kind === 'snake');
    return smooth([a, ...mid, b]).map((p) => turn(p, q));
  }
  const a = turn(sidePoint(offsetOf(from)), q);
  const b = turn(sidePoint(offsetOf(to)), quarterOf(sideOf(to), me));
  return smooth([a, ...fallback(a, b, kind === 'snake'), b]);
}

/** Unit direction of the path at index i. */
export function heading(path: readonly Pt[], i: number): Pt {
  const a = path[Math.max(0, i - 1)];
  const b = path[Math.min(path.length - 1, i + 1)];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}
