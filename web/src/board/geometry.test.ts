import { describe, expect, it } from 'vitest';
import engine from '../../../crates/engine/src/layout.rs?raw';
import { DAILY, LAYOUT } from './demo/samples';
import {
  GRID, HOME, PLATE, YARD, cellOf, cellPoint, columnPoint, destination, nearest, platePoint, progressAt,
  progressPose, tokenPoses, turn,
} from './geometry';
import { linkPath } from './links';
import { WORDS, trapCentre, wordHalf } from './trapPlace';

const VIEWERS = [null, 0, 1, 2, 3];
const cells = Array.from({ length: 52 }, (_, i) => i);
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe.each(VIEWERS)('board seen by seat %s', (me) => {
  it('has 52 different track cells inside the grid', () => {
    const keys = new Set(cells.map((c) => {
      const p = cellPoint(c, me);
      expect(p.x > 0 && p.x < GRID && p.y > 0 && p.y < GRID).toBe(true);
      return `${p.x},${p.y}`;
    }));
    expect(keys.size).toBe(52);
  });

  it('puts neighbours next to each other, with 4 diagonal corners', () => {
    let diagonal = 0;
    for (const c of cells) {
      const a = cellPoint(c, me);
      const b = cellPoint((c + 1) % 52, me);
      const dx = Math.abs(a.x - b.x);
      const dy = Math.abs(a.y - b.y);
      expect(Math.max(dx, dy)).toBeCloseTo(1, 6);
      if (dx > 0.5 && dy > 0.5) diagonal++;
    }
    expect(diagonal).toBe(4);
  });

  it('runs clockwise', () => {
    let area = 0;
    for (const c of cells) {
      const a = cellPoint(c, me);
      const b = cellPoint((c + 1) % 52, me);
      area += a.x * b.y - b.x * a.y;
    }
    expect(area).toBeGreaterThan(0); // y points down
  });

  it('leads every home column from the last track cell to the centre', () => {
    const track = new Set(cells.map((c) => JSON.stringify(cellPoint(c, me))));
    for (const seat of [0, 1, 2, 3]) {
      let prev = progressPose(seat, 0, 50, me);
      for (let i = 0; i < 5; i++) {
        const p = columnPoint(seat, i, me);
        expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeCloseTo(1, 6);
        expect(track.has(JSON.stringify(p))).toBe(false);
        prev = { ...p, s: 1 };
      }
      const home = progressPose(seat, 0, HOME, me);
      expect(Math.hypot(home.x - 7.5, home.y - 7.5)).toBeLessThan(1.5);
    }
  });

  it.each(DAILY.map((l, n) => [n, l] as const))('keeps the links of layout %i on the board, from cell to cell', (_, layout) => {
    for (const [kind, list] of [['ladder', layout.ladders], ['snake', layout.snakes]] as const) {
      for (const [a, b] of list) {
        const path = linkPath(a, b, kind, me);
        close(path[0], cellPoint(a, me));
        close(path[path.length - 1], cellPoint(b, me));
        for (const p of path) expect(p.x > 0 && p.x < GRID && p.y > 0 && p.y < GRID).toBe(true);
        // never across a yard plate, where the tokens wait
        for (const p of path) {
          const c = platePoint(Math.floor(a / 13), me);
          expect(Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y))).toBeGreaterThan(PLATE / 2);
        }
      }
    }
  });
});

describe.each(DAILY.map((l, n) => [n, l] as const))('slides of layout %i can be told apart', (_, layout) => {
  const all = [
    ...layout.ladders.map(([a, b]) => ({ a, b, path: linkPath(a, b, 'ladder', 0) })),
    ...layout.snakes.map(([a, b]) => ({ a, b, path: linkPath(a, b, 'snake', 0) })),
  ];
  it('no slide covers the start or end of another', () => {
    for (const l of all) {
      for (const other of all) {
        if (l === other) continue;
        for (const end of [cellPoint(other.a, 0), cellPoint(other.b, 0)]) {
          const d = Math.min(...l.path.map((p) => Math.hypot(p.x - end.x, p.y - end.y)));
          expect(d, `${l.a}>${l.b} near an end of ${other.a}>${other.b}`).toBeGreaterThan(0.55);
        }
      }
    }
  });
  it('never crosses another slide', () => {
    const cross = (p: typeof all[0]['path'], q: typeof p) => {
      const side = (a: typeof p[0], b: typeof a, c: typeof a) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const at = [];
      for (let i = 1; i < p.length; i++) {
        for (let j = 1; j < q.length; j++) {
          if (side(p[i - 1], p[i], q[j - 1]) * side(p[i - 1], p[i], q[j]) < 0
            && side(q[j - 1], q[j], p[i - 1]) * side(q[j - 1], q[j], p[i]) < 0) at.push(p[i]);
        }
      }
      return at;
    };
    const points = all.flatMap((l, i) => all.slice(i + 1).flatMap((m) => cross(l.path, m.path)));
    expect(points).toEqual([]);
  });
});

describe('rotation', () => {
  it.each([0, 1, 2, 3])('puts seat %s at the bottom left for itself', (me) => {
    const yard = platePoint(me, me);
    expect(yard.x).toBeLessThan(7.5);
    expect(yard.y).toBeGreaterThan(7.5);
    close(cellPoint(13 * me, me), cellPoint(0, 0));
  });
  it('moves every seat by one corner per quarter turn', () => {
    for (const c of cells) close(cellPoint(c, 0), turn(cellPoint(c, 1), 1));
    close(turn({ x: 1, y: 2 }, 4), { x: 1, y: 2 });
  });
  it('keeps yard slots side by side in every corner', () => {
    for (const seat of [0, 1, 2, 3]) {
      const [a, b] = [0, 1].map((t) => progressPose(seat, t, YARD, 0));
      expect(a.y).toBeCloseTo(b.y, 6);
      expect(b.x - a.x).toBeGreaterThan(1.1);
    }
  });
});

describe('positions', () => {
  it('maps progress to cells and back', () => {
    expect(cellOf(3, 13)).toBe(0);
    expect(cellOf(0, 50)).toBe(50);
    expect(cellOf(0, 51)).toBeNull();
    expect(cellOf(0, YARD)).toBeNull();
    for (const seat of [0, 1, 2, 3]) {
      for (let p = 0; p <= 50; p++) expect(progressAt(seat, cellOf(seat, p)!)).toBe(p);
    }
  });
  it('shows every token when eight share a cell', () => {
    const poses = [...tokenPoses({ 0: [21, 21], 1: [8, 8], 2: [47, 47], 3: [34, 34] }, 0).values()];
    for (let i = 0; i < 8; i++) {
      for (let j = i + 1; j < 8; j++) {
        expect(Math.hypot(poses[i].x - poses[j].x, poses[i].y - poses[j].y)).toBeGreaterThan(0.35);
      }
    }
  });
  it('previews the end of a slide', () => {
    expect(destination(0, YARD, 6, LAYOUT)).toEqual({ land: 0, final: 0, slide: null });
    expect(destination(0, 9, 6, LAYOUT)).toEqual({ land: 15, final: 22, slide: 'ladder' });
    expect(destination(1, 9, 3, LAYOUT)).toEqual({ land: 12, final: 5, slide: 'snake' });
    expect(destination(2, 50, 6, LAYOUT)).toEqual({ land: 56, final: 56, slide: null });
  });
  it('picks the nearest target within reach', () => {
    const items = [{ x: 1, y: 1 }, { x: 2, y: 1 }];
    expect(nearest({ x: 1.6, y: 1 }, items, 1)).toBe(items[1]);
    expect(nearest({ x: 9, y: 9 }, items, 1)).toBeNull();
  });
});

describe('trap scene', () => {
  it('keeps jaws and all three words on the board for every cell and rotation', () => {
    for (const me of [null, 0, 1, 2, 3]) {
      for (let cell = 0; cell < 52; cell++) {
        const c = trapCentre(cellPoint(cell, me));
        const boxes = [{ x: c.x, y: c.y, half: { x: 4.4, y: 4.4 } }, ...WORDS.map((w) => ({ x: c.x + w.x, y: c.y + w.y, half: wordHalf(w) }))];
        for (const b of boxes) {
          for (const k of ['x', 'y'] as const) {
            expect(b[k] - b.half[k], `cell ${cell}, me ${me}`).toBeGreaterThanOrEqual(-1e-9);
            expect(b[k] + b.half[k], `cell ${cell}, me ${me}`).toBeLessThanOrEqual(GRID + 1e-9);
          }
        }
      }
    }
  });
});

describe('daily layouts', () => {
  it('are the ones of the engine', () => {
    const side = /side\(\((\d+), (\d+)\), \((\d+), (\d+)\), \[([\d, ]+)\]\)/g;
    const found = [...engine.matchAll(side)].map((m) => [m[1], m[2], m[3], m[4], ...m[5].split(',')].map(Number));
    const ours = DAILY.map((l) => [...l.ladders[0], ...l.snakes[0], ...l.placeable.slice(0, 4)]);
    expect(found).toEqual(ours); // the first is STANDARD
  });
  it('have hand-placed curves', () => {
    for (const l of DAILY) {
      // a generic ladder is a straight line
      const path = linkPath(...l.ladders[0], 'ladder', 0);
      const [a, b] = [path[0], path[path.length - 1]];
      const off = Math.max(...path.map((p) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y)));
      expect(off).toBeGreaterThan(0.1);
    }
  });
});
