// The cast with bodies, and their props, for the share picture. Fixed colours:
// the picture always has the light look, whatever theme the app is in.
import type { ReactNode } from 'react';
import { EmblemArt, type Mood } from '../board/Emblem';
import type { Seat } from '../net/protocol';
import { box } from '../ui/art/ink';

export const INK = '#1d2545';
export const WHITE = '#ffffff';
const EDGE = '#c3cfe4';
const STEEL = '#e6edf8';
const STEEL_DEEP = '#93a4c4';
const SEATS = ['#f2503f', '#12a06e', '#ffb51f', '#2e77f0'];
const SEATS_DEEP = ['#c22f20', '#0a7550', '#d98500', '#1f5bc4'];
export const seatColour = (seat: Seat) => SEATS[seat % 4]!;
export const seatDeep = (seat: Seat) => SEATS_DEEP[seat % 4]!;

export const Solid = ({ d, fill, deep, edge = 10 }: { d: string; fill: string; deep: string; edge?: number }) => (
  <><path d={d} fill={deep} transform={`translate(0 ${edge})`} /><path d={d} fill={fill} /></>
);

type Arms = 'up' | 'down' | 'point' | 'hold' | 'cheeks';
// Left arm first, in the units of the body.
const ARMS: Record<Arms, [string, string]> = {
  up: ['M-15-27C-28-34-35-46-37-60', 'M15-27C28-34 35-46 37-60'],
  down: ['M-16-26C-24-22-27-15-26-8', 'M16-26C24-22 27-15 26-8'],
  point: ['M-15-25C-25-20-24-10-14-9', 'M15-27C27-28 38-31 48-36'],
  hold: ['M-15-25C-22-14-16-9-6-11', 'M15-25C22-14 16-9 6-11'],
  cheeks: ['M-15-24C-30-28-31-40-22-46', 'M15-24C30-28 31-40 22-46'],
};

interface CharacterProps { seat: Seat; mood?: Mood; x: number; y: number; size: number; arms?: Arms; tilt?: number; children?: ReactNode }

/** Stands with its feet at x, y. About 98 units high. */
export function Character({ seat, mood, x, y, size, arms = 'down', tilt = 0, children }: CharacterProps) {
  const fill = seatColour(seat);
  const deep = seatDeep(seat);
  const limbs = ARMS[arms].map((d) => (
    <g key={d} fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={d} stroke={deep} strokeWidth="11" transform="translate(0 2)" /><path d={d} stroke={fill} strokeWidth="10" /></g>
  ));
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
      {seat === 0 && (
        <g fill="none" strokeLinecap="round">
          <path d="M-12-8C-34 0-46-8-50-24" stroke={deep} strokeWidth="15" transform="translate(0 2)" />
          <path d="M-12-8C-34 0-46-8-50-24" stroke={fill} strokeWidth="14" /><path d="M-49.5-22L-50.5-28" stroke={WHITE} strokeWidth="12" />
        </g>
      )}
      {seat === 3 && <circle cx="-19" cy="-9" r="7" fill={WHITE} />}
      {arms === 'up' && limbs}
      <Solid edge={4} fill={fill} deep={deep} d="M-20-8C-22-28-13-42 0-42S22-28 20-8Q19-3 13-3H-13Q-19-3-20-8Z" />
      <ellipse cy="-15" rx="11.5" ry="10.5" fill={WHITE} opacity=".6" />
      {(arms === 'down' || arms === 'point' || arms === 'hold') && limbs}
      {children}
      <g transform="translate(0 -60) scale(1.72)"><EmblemArt seat={seat} mood={mood} rim={false} /></g>
      {arms === 'cheeks' && limbs}
    </g>
  );
}

export const Flag = ({ x, y, seat, h = 190, turn = 0 }: { x: number; y: number; seat: Seat; h?: number; turn?: number }) => {
  const cloth = `M${h * 0.08} ${-h * 0.95}L${h * 0.62} ${-h * 0.7}L${h * 0.08} ${-h * 0.45}Z`;
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeLinejoin="round" strokeLinecap="round">
      <path d={`M0 0V${-h}`} stroke={INK} strokeWidth={h * 0.075} />
      <path d={cloth} fill={seatDeep(seat)} stroke={seatDeep(seat)} strokeWidth={h * 0.07} transform={`translate(0 ${h * 0.05})`} />
      <path d={cloth} fill={seatColour(seat)} stroke={seatColour(seat)} strokeWidth={h * 0.07} />
    </g>
  );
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
    <path d={box(0, 12, w, h, 48)} fill="#6fb4e8" opacity=".5" />
    <path d={box(0, 0, w, h, 48)} fill="#bfe4ff" opacity=".34" />
    <path d={box(0, 0, w, h, 48)} fill="none" stroke={WHITE} strokeWidth="10" />
    <path d={`M44 ${h * 0.42}V96Q44 48 92 48H${w * 0.42}M${w - 46} ${h - 130}V${h - 84}`} fill="none" stroke={WHITE} strokeWidth="18" strokeLinecap="round" />
  </g>
);

const PIPS: Record<5 | 6, [number, number][]> = {
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.3, 0.24], [0.7, 0.24], [0.3, 0.5], [0.7, 0.5], [0.3, 0.76], [0.7, 0.76]],
};
export const Die = ({ x, y, size, pips, turn = 0 }: { x: number; y: number; size: number; pips: 5 | 6; turn?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) translate(${-size / 2} ${-size / 2})`}>
    <Solid fill={WHITE} deep={EDGE} edge={size * 0.1} d={box(0, 0, size, size, size * 0.26)} />
    {PIPS[pips].map(([a, b]) => <circle key={`${a}-${b}`} cx={a * size} cy={b * size} r={size * 0.095} fill={INK} />)}
  </g>
);

/** A step. Its feet stand on the table. */
export const Block = ({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) => <path d={box(x - w / 2, y, w, h, 36)} fill={fill} />;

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
