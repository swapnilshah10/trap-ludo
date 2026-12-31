// Matchbox printing: every shape is a flat colour, printed slightly off the
// ink outline that is laid over it.
import type { ReactNode } from 'react';

export const INK = 'var(--ink)';
export const PAPER = 'var(--paper)';
export const RED = 'var(--seat-0)';
export const TEAL = 'var(--seat-1)';
export const GOLD = 'var(--seat-2)';
export const BLUE = 'var(--seat-3)';

interface InkedProps { d: string; fill: string; w?: number; off?: number }

export const Inked = ({ d, fill, w = 2.4, off = 1.6 }: InkedProps) => (
  <>
    <path d={d} fill={fill} transform={`translate(${off} ${off * 0.8})`} />
    <path d={d} fill="none" stroke={INK} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
  </>
);

export const Line = ({ d, w = 2.4, color = INK }: { d: string; w?: number; color?: string }) => (
  <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
);

export const Dot = ({ x, y, r, fill = INK }: { x: number; y: number; r: number; fill?: string }) => (
  <circle cx={x} cy={y} r={r} fill={fill} />
);

export const circle = (x: number, y: number, r: number, ry = r): string =>
  `M${x - r} ${y}a${r} ${ry} 0 1 0 ${2 * r} 0a${r} ${ry} 0 1 0 ${-2 * r} 0Z`;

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
export const Art = ({ box, size, label, className, children }: ArtProps) => (
  <svg
    viewBox={box}
    className={className}
    {...(size ? { width: size, height: size } : {})}
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
  >
    {children}
  </svg>
);

// A Ludo token with a face, 40 x 52, feet at y 50.
export const Pawn = ({ fill, look = 0, mouth = 'o', w }: { fill: string; look?: number; mouth?: 'o' | 'grin'; w?: number }) => (
  <>
    <Inked fill={fill} w={w} d="M12 24C12 33 6 37 5 49H35C34 37 28 33 28 24Z" />
    <Inked fill={fill} w={w} d={circle(20, 15, 11.5)} />
    <path d={circle(16, 14, 3.6, 4.2) + circle(25, 14, 3.6, 4.2)} fill={PAPER} stroke={INK} strokeWidth="1.4" />
    <Dot x={16 + look} y={14} r={1.7} />
    <Dot x={25 + look} y={14} r={1.7} />
    {mouth === 'o' ? <ellipse cx={20.5} cy={21.6} rx={1.9} ry={2.2} fill={INK} /> : <Line w={1.8} d="M16 20.5Q20.5 24.5 25 20.5" />}
  </>
);
