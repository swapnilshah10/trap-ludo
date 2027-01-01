// Path-traced pictures of the board and its traps, in web/public/art. The pieces
// and the dice are drawn: see Emblem.tsx and DieFace.tsx.
import type { Seat } from '../net/protocol';

const at = (name: string) => `./art/${name}.webp`;
export const tileSrc = (seat: Seat) => at(`tile-${seat % 4}`);
export const boardSrc = (dark: boolean) => at(dark ? 'board-dark' : 'board');
export const JAW_SRC = at('jaw');
export const SNAKE_SRC = at('snake');

/** Loads what a game shows without warning, so that the first trap is not blank. */
let warm = false;
export function warmUp(): void {
  if (warm) return;
  warm = true;
  new Image().src = JAW_SRC;
}
