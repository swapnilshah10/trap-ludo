// Path-traced pictures of the pieces, in web/public/art. They are the same in both themes.
import type { Seat } from '../net/protocol';

export type Mood = 'calm' | 'laugh' | 'sad';

const at = (name: string) => `/art/${name}.webp`;
/** A head, 1024 pixels wide, or 320 for places up to about 100 pixels. */
export const headSrc = (seat: Seat, mood: Mood, small = false) => at(`${small ? 'small' : 'head'}-${seat % 4}-${mood}`);
/** The standing piece with its foot, 68 wide and 90 high. */
export const pieceSrc = (seat: Seat, mood: Mood) => at(`piece-${seat % 4}-${mood}`);
export const tokenSrc = (seat: Seat) => at(`token-${seat % 4}`);
export const tileSrc = (seat: Seat) => at(`tile-${seat % 4}`);
/** The six faces next to each other. Without a seat: ivory. */
export const dieSrc = (seat: Seat | null) => at(`die-${seat === null ? 4 : seat % 4}`);
export const boardSrc = (dark: boolean) => at(dark ? 'board-dark' : 'board');
export const JAW_SRC = at('jaw');
export const SNAKE_SRC = at('snake');

/** Loads what a game shows without warning, so that no die or trap is blank at first. */
let warm = false;
export function warmUp(): void {
  if (warm) return;
  warm = true;
  for (const src of [...[0, 1, 2, 3, null].map(dieSrc), JAW_SRC]) new Image().src = src;
}
