// The cast: Fox, Frog, Bear and Bunny, carved in facets, lacquered and inlaid.
// The pictures come from renders.ts; the outline is drawn here, for small signs
// in one colour. The outline alone tells them apart.
import type { FC, ReactNode } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { headSrc, type Mood, pieceSrc } from './renders';

export type { Mood } from './renders';

const INK = 'var(--ink)';
const WHITE = '#fff';

export const castName = (seat: Seat) => [t('Fox'), t('Frog'), t('Bear'), t('Bunny')][seat % 4];
/** Seat colour of the board and of other large areas. It is a little brighter in the dark. */
export const seatColour = (seat: Seat) => `var(--seat-${seat})`;
/** Colour of the piece itself, the same in both themes. */
const TOY = ['#c8432f', '#1b7f5f', '#dda233', '#2f64ad'];
export const toyColour = (seat: Seat) => TOY[seat % 4];
/** Darker shade of each seat colour, for lower edges and planes in the shade. */
const DEEP = ['#95301f', '#115641', '#a06a12', '#1f4579'];
export const seatDeep = (seat: Seat) => DEEP[seat % 4];

// The right half of every outline in a -24..24 box, from the top to the chin.
type P = [number, number];
const HALF: P[][] = [
  [[0, -8], [6, -10], [17.5, -23.5], [20, 1], [11, 14], [0, 22]],
  [[0, -9], [5, -10], [8, -17], [16.5, -16.5], [20.5, -6], [23.3, 5], [14, 17], [0, 20]],
  [[0, -14], [8, -15], [12, -21.4], [19, -20.4], [21.8, -12], [17.6, -6.6], [20, 4], [13, 17], [0, 22.4]],
  [[0, -5], [3, -6], [4, -21], [8.4, -24.2], [13.7, -18], [11.8, -3], [17, 6], [11, 17], [0, 22.2]],
];
const poly = (points: P[]) => `M${points.map((p) => p.join(' ')).join('L')}Z`;
const OUTLINE = HALF.map((half) => poly([...half, ...half.slice(1, -1).reverse().map(([x, y]): P => [-x, y])]));

/** The outline alone, in one colour. */
export const Silhouette = ({ seat }: { seat: Seat }) => <path d={OUTLINE[seat % 4]} />;

/** Sign on a seat colour: white or ink, whichever is easier to see. */
export const glyphFill = (seat: Seat) => `var(--tl-on-${seat % 4})`;

/** One-colour head in a -10..10 box, for dice, start cells and empty slots. */
export const Glyph = ({ seat, fill = WHITE }: { seat: Seat; fill?: string }) => (
  <g transform="scale(.42)" fill={fill}><Silhouette seat={seat} /></g>
);

/** The head as a group in a -24..24 box, for use inside another SVG. */
export const EmblemArt = ({ seat, mood = 'calm', small = false }: { seat: Seat; mood?: Mood; small?: boolean }): ReactNode => (
  <image href={headSrc(seat, mood, small)} x="-25" y="-25" width="50" height="50" />
);

/** The standing piece, for use inside another SVG: its foot is at 0, 0 and it is 90 high. */
export const PieceArt = ({ seat, mood = 'calm' }: { seat: Seat; mood?: Mood }) => (
  <image href={pieceSrc(seat, mood)} x="-34" y="-90" width="68" height="90" />
);

// Middle and half width of the right eye.
const EYES: [number, number, number][] = [[9, 1, 4.1], [12.6, -9.6, 4.2], [7.8, -1.8, 3.5], [8, 3.6, 3.7]];

/** A mask that fits every head, with slits for the eyes. */
export function Mask({ seat }: { seat: Seat }) {
  const [x, y, w] = EYES[seat % 4]!;
  const out = x + w + 3.4;
  const slit = (k: number) => `M${k * (x - w * 0.9)} ${y + 2}L${k * (x + w)} ${y - 1.6}L${k * (x + w * 0.6)} ${y + 2.4}Z`;
  return <path fillRule="evenodd" fill={INK} stroke={INK} strokeLinejoin="round" d={`M${-out} ${y - 4.6}L0 ${y - 2.6}L${out} ${y - 4.6}L${out - 2} ${y + 4.6}L0 ${y + 6}L${-out + 2} ${y + 4.6}Z${slit(1)}${slit(-1)}`} />;
}

export const Emblem: FC<{ seat: Seat; size?: number; mood?: Mood }> = ({ seat, size = 48, mood = 'calm' }) => (
  <svg width={size} height={size} viewBox="-24 -25 48 48" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
    <EmblemArt seat={seat} mood={mood} small={size < 100} />
  </svg>
);
