// The cast with bodies, and their props, for the share picture. Fixed colours:
// the picture always has the light look, whatever theme the app is in.
import type { ReactNode } from 'react';
import { DieFace } from '../board/DieFace';
import { type Mood, PieceArt } from '../board/Emblem';
import type { Seat } from '../net/protocol';
import { box } from '../ui/art/ink';

export const INK = '#17212b';
export const WHITE = '#ffffff';
const STEEL = '#dfe5e8';
const STEEL_DEEP = '#85939d';
const SEATS = ['#c8432f', '#1b7f5f', '#dda233', '#2f64ad'];
const SEATS_DEEP = ['#95301f', '#115641', '#a06a12', '#1f4579'];
export const seatColour = (seat: Seat) => SEATS[seat % 4]!;
export const seatDeep = (seat: Seat) => SEATS_DEEP[seat % 4]!;

export const Solid = ({ d, fill, deep, edge = 10 }: { d: string; fill: string; deep: string; edge?: number }) => (
  <><path d={d} fill={deep} transform={`translate(0 ${edge})`} /><path d={d} fill={fill} /></>
);

interface CharacterProps { seat: Seat; mood?: Mood; x: number; y: number; size: number; tilt?: number; children?: ReactNode }

/** A piece with its foot at x, y. About 98 units high. */
export const Character = ({ seat, mood, x, y, size, tilt = 0, children }: CharacterProps) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
    <ellipse cx="2" cy="-1" rx="24" ry="4" fill={INK} opacity=".3" />
    <g transform="scale(1.1)"><PieceArt seat={seat} mood={mood} /></g>
    {children}
  </g>
);

/** One star for every day of a streak. */
export const Star = ({ x, y, r = 38 }: { x: number; y: number; r?: number }) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const d = i % 2 ? r * 0.5 : r;
    return `${(x + Math.cos(a) * d).toFixed(1)} ${(y + Math.sin(a) * d).toFixed(1)}`;
  });
  return <path d={`M${points.join('L')}Z`} fill={SEATS[2]} stroke={INK} strokeWidth={r * 0.16} strokeLinejoin="round" />;
};

const teeth = (n: number, w: number, h: number, up: number) => {
  const step = (2 * w) / n;
  const sag = (v: number) => up * Math.sqrt(Math.max(0, 1 - (v / w) ** 2)) * w * 0.3;
  return Array.from({ length: n }, (_, i) => {
    const x = -w + i * step;
    const mid = x + step / 2;
    return `M${x + 3} ${sag(x + 3)}L${mid} ${sag(mid) - h}L${x + step - 3} ${sag(x + step - 3)}Z`;
  }).join('');
};

/** Jaws around somebody: the far row, the prey, the near row. `w` is half the width. */
export const Jaws = ({ x, y, w = 200, children }: { x: number; y: number; w?: number; children?: ReactNode }) => {
  const near = teeth(5, w, w * 0.5, 1);
  const lip = `M${-w * 1.02} 4A${w * 1.02} ${w * 0.33} 0 0 0 ${w * 1.02} 4`;
  return (
    <g transform={`translate(${x} ${y})`} strokeLinejoin="round">
      <ellipse rx={w * 1.06} ry={w * 0.36} fill={STEEL_DEEP} cy="16" />
      <ellipse rx={w * 1.06} ry={w * 0.36} fill={STEEL} />
      <ellipse rx={w * 0.95} ry={w * 0.29} fill={INK} />
      <path d={teeth(6, w * 0.9, w * 0.42, -1)} fill={STEEL_DEEP} stroke={STEEL_DEEP} strokeWidth="8" />
      {children}
      <path d={near} fill={STEEL_DEEP} stroke={STEEL_DEEP} strokeWidth="10" transform="translate(0 10)" />
      <path d={near} fill={WHITE} stroke={WHITE} strokeWidth="10" />
      <path d={lip} fill="none" stroke={STEEL_DEEP} strokeWidth="34" transform="translate(0 14)" strokeLinecap="round" />
      <path d={lip} fill="none" stroke={STEEL} strokeWidth="30" strokeLinecap="round" />
    </g>
  );
};

export const Ice = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g transform={`translate(${x - w / 2} ${y - h})`}>
    <path d={box(0, 12, w, h, 22)} fill="#6fb4e8" opacity=".5" />
    <path d={box(0, 0, w, h, 22)} fill="#bfe4ff" opacity=".34" />
    <path d={box(0, 0, w, h, 22)} fill="none" stroke={WHITE} strokeWidth="10" />
    <path d={`M44 ${h * 0.42}V96Q44 48 92 48H${w * 0.42}M${w - 46} ${h - 130}V${h - 84}`} fill="none" stroke={WHITE} strokeWidth="18" strokeLinecap="round" />
  </g>
);

export const Die = ({ x, y, size, pips, turn = 0 }: { x: number; y: number; size: number; pips: 5 | 6; turn?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size / 48})`}><DieFace seat={null} pips={pips} /></g>
);

/** A step. Its feet stand on the table. */
export const Block = ({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) => <path d={box(x - w / 2, y, w, h, 14)} fill={fill} />;

const SPOTS = [
  [70, 470, 17], [150, 610, 11], [96, 760, 14], [250, 480, 12], [1006, 480, 16], [930, 600, 12],
  [1010, 730, 18], [820, 470, 10], [196, 820, 9], [890, 830, 11], [60, 860, 10], [1030, 850, 9],
] as const;
/** Round bits in the air, always in the same places. `skip` has the colour of the background. */
export const Bits = ({ skip }: { skip: Seat }) => {
  const colours = [...SEATS.filter((_, i) => i !== skip), WHITE];
  return <>{SPOTS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={colours[i % colours.length]} />)}</>;
};

export const SwapArrows = ({ y }: { y: number }) => (
  <g fill="none" stroke={WHITE} strokeWidth="22" strokeLinecap="round" strokeLinejoin="round">
    <path d={`M430 ${y}Q540 ${y - 66} 650 ${y}M606 ${y - 48}L654 ${y + 2}L590 ${y + 22}`} />
    <path d={`M650 ${y + 96}Q540 ${y + 162} 430 ${y + 96}M474 ${y + 144}L426 ${y + 94}L490 ${y + 74}`} />
  </g>
);
