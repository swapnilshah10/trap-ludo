// Vinyl toys: flat shapes with one solid lower edge in a darker shade.
import type { ReactNode } from 'react';
import { EmblemArt, type Mood } from '../../board/Emblem';
import type { Seat } from '../../net/protocol';

export const INK = 'var(--ink)';
export const PAPER = 'var(--paper)';
export const EDGE = 'var(--paper-edge)';
export const OUTLINE = 'var(--outline)'; // lines that stand on a surface, not on a toy
export const PIT = 'var(--pit)'; // a hole in the ground
export const RIM = 'var(--rim)'; // keeps dark toys visible in the dark theme
export const RED = 'var(--seat-0)';
export const TEAL = 'var(--seat-1)';
export const GOLD = 'var(--seat-2)';
export const BLUE = 'var(--seat-3)';
export const SLATE = '#8593b5';
export const WOOD = '#e0a862';
export const WOOD_DEEP = '#b97f3d';

const darker = (fill: string) => (fill === PAPER ? EDGE : `color-mix(in srgb, ${fill} 74%, var(--ink))`);

interface ToyProps { d: string; fill: string; edge?: number; round?: number }

// `edge` is the depth of the lower edge, `round` softens sharp corners.
export const Toy = ({ d, fill, edge = 3, round = 2 }: ToyProps) => {
  const deep = darker(fill);
  return (
    <>
      <path d={d} fill={deep} stroke={deep} strokeWidth={round} strokeLinejoin="round" transform={`translate(0 ${edge})`} />
      {fill === PAPER && <path d={d} fill={deep} stroke={deep} strokeWidth={round + 1.6} strokeLinejoin="round" />}
      <path d={d} fill={fill} stroke={fill} strokeWidth={round} strokeLinejoin="round" />
    </>
  );
};

export const Line = ({ d, w = 2.4, color = INK }: { d: string; w?: number; color?: string }) => (
  <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
);

export const Dot = ({ x, y, r, fill = INK }: { x: number; y: number; r: number; fill?: string }) => (
  <circle cx={x} cy={y} r={r} fill={fill} />
);

export const circle = (x: number, y: number, r: number, ry = r): string =>
  `M${x - r} ${y}a${r} ${ry} 0 1 0 ${2 * r} 0a${r} ${ry} 0 1 0 ${-2 * r} 0Z`;

export const box = (x: number, y: number, w: number, h: number, r: number): string =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;

export function star(x: number, y: number, points: number, outer: number, inner: number): string {
  const at = (i: number) => {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    return `${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`;
  };
  return `M${Array.from({ length: points * 2 }, (_, i) => at(i)).join('L')}Z`;
}

interface ArtProps { box: string; size?: number; label?: string; className?: string; children: ReactNode }

// Decorative unless it gets a label.
export const Art = ({ box: viewBox, size, label, className, children }: ArtProps) => (
  <svg
    viewBox={viewBox}
    className={className}
    {...(size ? { width: size, height: size } : {})}
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
  >
    {children}
  </svg>
);

// A player's animal inside another picture: centre and width.
export const Head = ({ seat, x, y, size, mood, turn = 0 }: { seat: Seat; x: number; y: number; size: number; mood?: Mood; turn?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size / 48})`}><EmblemArt seat={seat} mood={mood} /></g>
);

// A flag, with its foot at x, y.
export const Flag = ({ x, y, fill, h = 34 }: { x: number; y: number; fill: string; h?: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <Line w={3.2} color={OUTLINE} d={`M0 0V${-h}`} />
    <Toy fill={fill} edge={2} d={`M1.5 ${-h}L${h * 0.55} ${-h * 0.76}L1.5 ${-h * 0.52}Z`} />
  </g>
);

const TEETH = 'l3.4 8l3.4-8l3.4 8l3.4-8l3.4 8l3.4-8';
// The open mouth of a real trap, 48 wide, centre at x, y.
export const Pit = ({ x, y, children }: { x: number; y: number; children?: ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse rx="24" ry="11" fill={PIT} />
    {children}
    <path d={`M-22 1Q-20 3-18.6 1${TEETH}l3.4 8l3.4-8l3.4 8l3.4-8l3.2 0Q21 3 23 1Q23 13 0 13T-22 1Z`} fill={PAPER} stroke={EDGE} strokeWidth="1.2" strokeLinejoin="round" />
  </g>
);
