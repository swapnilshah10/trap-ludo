// Where the trap scene sits. Pure, so a test can prove that it never leaves the board.
import { GRID, type Pt } from './geometry';

/** The scene is a square of this many cells. */
export const SCENE = 8;
/** The three giggles: middle (cells from the centre of the scene), turn in degrees, size. */
export const WORDS = [
  { x: -2.8, y: -3, turn: -14, size: 1 },
  { x: 2.6, y: -3.5, turn: 9, size: 1.25 },
  { x: 2.9, y: 3.1, turn: 16, size: 0.85 },
];
/** Box of one word at size 1, in cells, with room for the bounce when it pops up. */
export const WORD = { w: 4.3, h: 2 };
/** The jaws reach this far from the centre on every side. */
const JAWS = 4.4;

/** Half width and half height of a turned word. */
export function wordHalf({ turn, size }: { turn: number; size: number }): Pt {
  const a = (Math.abs(turn) * Math.PI) / 180;
  return {
    x: ((WORD.w * Math.cos(a) + WORD.h * Math.sin(a)) * size) / 2,
    y: ((WORD.w * Math.sin(a) + WORD.h * Math.cos(a)) * size) / 2,
  };
}

/** Centre of the scene: as close to the cell as the edges of the board allow. */
export function trapCentre(cell: Pt): Pt {
  const fit = (k: 'x' | 'y') => {
    const before = Math.max(JAWS, ...WORDS.map((w) => wordHalf(w)[k] - w[k]));
    const after = Math.max(JAWS, ...WORDS.map((w) => wordHalf(w)[k] + w[k]));
    return Math.min(GRID - after, Math.max(before, cell[k]));
  };
  return { x: fit('x'), y: fit('y') };
}
