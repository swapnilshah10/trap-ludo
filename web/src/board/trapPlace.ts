// Where the trap scene sits. Pure, so a test can prove that it never leaves the board.
import { GRID, type Pt } from './geometry';

/** The scene is a square of this many cells. */
export const SCENE = 8;
/** The word above the scene: its middle, from the centre of the scene, and its size in cells. */
export const WORD = { y: -4.9, w: 6.4, h: 1.2 };
/** The jaws reach this far from the centre on every side. */
const JAWS = 4.4;

/** Centre of the scene: as close to the cell as the edges of the board allow. */
export function trapCentre(cell: Pt): Pt {
  const fit = (v: number, before: number) => Math.min(GRID - JAWS, Math.max(before, v));
  return { x: fit(cell.x, JAWS), y: fit(cell.y, Math.max(JAWS, WORD.h / 2 - WORD.y)) };
}
