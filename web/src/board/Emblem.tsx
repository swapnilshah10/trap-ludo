import type { FC, ReactNode } from 'react';
import type { Seat } from '../net/protocol';

export type Mood = 'calm' | 'laugh' | 'sad';

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';
export const seatColour = (seat: Seat) => `var(--seat-${seat})`;

// Paper on marigold is too faint, so the elephant is printed in ink.
export const glyphFill = (seat: Seat) => (seat === 2 ? INK : PAPER);

// One-colour shapes in a -10..10 box, for tokens, pips and cells. Holes use evenodd.
const star = (points: number, outer: number, inner: number) =>
  Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = (i * Math.PI) / points - Math.PI / 2;
    return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  }).join('') + 'Z';
const dot = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

const GLYPHS = [
  star(10, 10, 6.3) + dot(0, 0, 3.4),
  'M-9.6 .6C-6-6.6 1.6-6.6 5-1.4L9.8-6 8.2 0 9.8 6 5 1.6C1.6 7-6 7-9.6 .6Z' + dot(-4.8, -0.9, 1.35) + 'M-.9-3.6C1-1.4 1 1.8-.9 4L.9 3.4C2.4 1.4 2.4-1 .9-3Z',
  'M9.2-1C9.2-5.8 5.6-7.4 1-7.4-.6-7.4-1.8-7-2.7-6.4-6-7.9-9-5.6-9.2-2L-9.7 5.6C-9.7 7.4-6.8 7.4-6.6 5.6L-6.2 1C-5.4 1.8-4.6 2.1-4 2.2V8H-.4V3.8H3.8V8H7.6V3C8.7 1.8 9.2 .6 9.2-1Z' + dot(-6, -2.8, 1.1) + 'M-2.6-4.4C-.6-4.6 .8-3 .4-1 .1 .6-1.4 1.2-2.6 .6-1.6-.8-1.6-2.8-2.6-4.4Z',
  'M0-11.4C4-10.4 6.6-6.4 6.2-2L8.6-.6 5.8 .6 7.4 3.4 4.2 3.2 5 6.2 1.7 5.2 1 11.6H-1L-1.7 5.2-5 6.2-4.2 3.2-7.4 3.4-5.8 .6-8.6-.6-6.2-2C-6.6-6.4-4-10.4 0-11.4Z' + dot(0, -4, 3.9) + dot(0, -3.6, 1.9),
];

export const Glyph = ({ seat, fill = PAPER, upright }: { seat: Seat; fill?: string; upright?: boolean }) => (
  <path d={GLYPHS[seat % 4]} fill={fill} fillRule="evenodd" transform={seat % 4 === 3 && !upright ? 'rotate(35)' : undefined} />
);

function Face({ mood, y = 0, s = 1, gap = 4.2 }: { mood: Mood; y?: number; s?: number; gap?: number }) {
  const line = { fill: 'none', stroke: INK, strokeWidth: 1.5, strokeLinecap: 'round' as const };
  return (
    <g transform={`translate(0 ${y}) scale(${s})`}>
      {[-gap, gap].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          {mood === 'laugh' ? (
            <path d="M-2.2 .6Q0-3 2.2 .6" {...line} strokeWidth={1.9} />
          ) : (
            <>
              <path d="M-2.6 0Q0-3 2.6 0 0 2.6-2.6 0Z" fill={PAPER} stroke={INK} strokeWidth={0.9} />
              <circle cx={mood === 'sad' ? 0 : 0.2} cy={mood === 'sad' ? 0.6 : -0.1} r="1.25" fill={INK} />
              <path d={mood === 'sad' ? `M${-2.6} ${x < 0 ? -2.6 : -4.4}L2.6 ${x < 0 ? -4.4 : -2.6}` : 'M-2.6-3.4Q0-5.2 2.6-3.4'} {...line} strokeWidth={1.2} />
            </>
          )}
        </g>
      ))}
      {mood === 'laugh' && (
        <>
          <path d="M-5 3.4Q0 4.8 5 3.4 4.6 9.8 0 9.8-4.6 9.8-5 3.4Z" fill={INK} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
          <path d="M-4 4.3Q0 5.4 4 4.3L3.7 5.9Q0 6.9-3.7 5.9Z" fill={PAPER} />
          <path d="M-2.4 8.9Q0 6.8 2.4 8.9 0 9.7-2.4 8.9Z" fill="var(--seat-0)" />
        </>
      )}
      {mood === 'calm' && <path d="M-3 4.6Q0 6.8 3 4.6" {...line} />}
      {mood === 'sad' && (
        <>
          <path d="M-2.6 6.4Q0 4 2.6 6.4" {...line} />
          <path d={`M${gap} 3.2q-1.7 2.8 0 3.4 1.7-.6 0-3.4Z`} fill={PAPER} stroke={INK} strokeWidth=".7" />
        </>
      )}
    </g>
  );
}

// Colour is printed a little off the ink lines, as on a matchbox label.
function Print({ d, fill, w = 1.8, dx = 0.8, dy = 0.7 }: { d: string; fill: string; w?: number; dx?: number; dy?: number }) {
  return (
    <>
      <path d={d} fill={fill} transform={`translate(${dx} ${dy})`} />
      <path d={d} fill="none" stroke={INK} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />
    </>
  );
}

const SUN_RAYS = star(14, 22.5, 14.6);

function Sun({ mood }: { mood: Mood }) {
  return (
    <>
      <Print d={SUN_RAYS} fill="var(--seat-0)" />
      <Print d={dot(0, 0, 12.6)} fill={PAPER} dx={0.4} dy={0.4} w={1.6} />
      <circle cx="-7.6" cy="3.4" r="1.9" fill="var(--seat-0)" opacity=".55" />
      <circle cx="7.6" cy="3.4" r="1.9" fill="var(--seat-0)" opacity=".55" />
      <path d="M0-10.4q-1.5 2.4 0 4 1.5-1.6 0-4Z" fill="var(--seat-0)" />
      <Face mood={mood} y={-1.6} s={0.98} />
      {mood !== 'laugh' && <path d="M0 2.2C-1.6 .8-4 1-5 2.6-6 4.2-8 3.8-8.4 2.4-7.4 5.6-2.6 5.6 0 3.6 2.6 5.6 7.4 5.6 8.4 2.4 8 3.8 6 4.2 5 2.6 4 1 1.6 .8 0 2.2Z" fill={INK} />}
    </>
  );
}

function Fish({ mood }: { mood: Mood }) {
  return (
    <>
      <Print d="M11 0L22 -11Q19.4-5.6 19.2 0T22 11Z" fill="var(--seat-1)" />
      <path d="M15.5-2.6L20-6.8M15.5 0H18.6M15.5 2.6L20 6.8" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
      <Print d="M-8-12Q0-21 8-10.5ZM-4 12.6Q0 19.6 6 10.8Z" fill="var(--seat-2)" />
      <Print d="M-22.5 1.4C-19-9-9-14 0-13.6 8-13 12.6-6 15 0 12.6 6.6 7 13.4-1 13.8-10 14-19 10-22.5 1.4Z" fill="var(--seat-1)" />
      <path d="M-1.4-13.2C3.4-8 3.6 8 -2 13.6" fill="none" stroke={INK} strokeWidth="1.5" />
      <path d="M4.6-8.4q3.4 2.2 0 5M4.6-2.6q3.4 2.2 0 5M4.6 3.2q3.4 2.2 0 5M9-5q3 2 0 4.6M9 .8q3 2 0 4.6" fill="none" stroke={PAPER} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M-20.6 .8C-17.4-7.6-9.6-11.6-3.2-11.4 .4-6 .4 6-3.6 11.6-11 12-18.4 8-20.6 .8Z" fill={PAPER} />
      <g transform="translate(-9.4 -1.6)"><Face mood={mood} s={0.98} gap={3.9} /></g>
    </>
  );
}

function Elephant({ mood }: { mood: Mood }) {
  return (
    <>
      {[1, -1].map((m) => (
        <g key={m} transform={`scale(${m} 1)`}>
          <Print d="M8-11C15-18 23-13 22.4-3 22 6 15 11.6 9.4 7Z" fill="var(--seat-2)" dx={0.8 * m} />
          <path d="M12-8.6C16.4-11.6 19-8 18.4-2.6 18 2.4 15 5.6 12 4.6Z" fill="var(--seat-0)" opacity=".85" />
        </g>
      ))}
      <Print d="M0-19C8.6-19 12.4-13 12-5 11.7 1.4 9 5 6 7L5.4 14C5.2 18.4 8 19.4 9.6 17.4 11.6 21 7.6 23 4.4 22.4-.6 21.6-5.4 18-5.8 12L-6 7C-9 5-11.7 1.4-12-5-12.4-13-8.6-19 0-19Z" fill="var(--seat-2)" />
      <path d="M-8.4-14.6Q0-7 8.4-14.6 5-19 0-19T-8.4-14.6Z" fill="var(--seat-0)" stroke={INK} strokeWidth="1.3" />
      <circle cx="0" cy="-14.6" r="1.8" fill={PAPER} />
      <Print d="M-6.4 8Q-12 9.4-13 15-8.4 14.6-5.8 12.4ZM6 8Q11.6 9.4 12.6 15 8 14.6 5.6 12.4Z" fill={PAPER} w={1.4} dx={0} dy={0} />
      <Face mood={mood} y={-3.2} s={0.95} gap={5} />
      {mood !== 'laugh' && <path d="M-3.4 11.4Q0 12.8 4 11.2M-2 15.4Q1 16.2 4.4 14.6" fill="none" stroke={INK} strokeWidth="1.1" strokeLinecap="round" />}
    </>
  );
}

function Feather({ mood }: { mood: Mood }) {
  return (
    <>
      <path d="M0 14Q1 21 7 24.6" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <Print d="M0 20.5C-3 15-9.4 17-10.4 12-15.4 13-15.4 7.4-17.6 5.6-20.6 3-17.4-.6-18-3.6-18.6-8-14.4-9.2-13.4-12.6-12-17.4-7.8-16.2-5.4-19-2.2-22.6 2.2-22.6 5.4-19 7.8-16.2 12-17.4 13.4-12.6 14.4-9.2 18.6-8 18-3.6 17.4-.6 20.6 3 17.6 5.6 15.4 7.4 15.4 13 10.4 12 9.4 17 3 15 0 20.5Z" fill="var(--seat-3)" />
      <path d="M-14.6-3.4H-16.6M-14 1.6L-16.4 2.6M-11.4 7.4L-13.6 9.6M-7.4 11.6L-8.8 14.6M-12.4-9L-14.6-10.4M-8-14L-9.4-16M14.6-3.4H16.6M14 1.6L16.4 2.6M11.4 7.4L13.6 9.6M7.4 11.6L8.8 14.6M12.4-9L14.6-10.4M8-14L9.4-16M0-17V-20" stroke={PAPER} strokeWidth="1.3" strokeLinecap="round" />
      <Print d="M0 14C-7 12-13.4 6.4-13.4-2.6-13.4-10.4-7-15.8 0-15.8S13.4-10.4 13.4-2.6C13.4 6.4 7 12 0 14Z" fill="var(--seat-2)" w={1.4} dx={0.5} dy={0.4} />
      <path d="M0 11C-5.8 9.4-10.8 4.6-10.8-2.4-10.8-9-5.6-13.2 0-13.2S10.8-9 10.8-2.4C10.8 4.6 5.8 9.4 0 11Z" fill={PAPER} />
      <path d="M-5.4-9.4Q-3-13 0-9.8 3-13 5.4-9.4 3.4-6.4 0-6.6-3.4-6.4-5.4-9.4Z" fill="var(--seat-1)" />
      <Face mood={mood} y={-2} s={0.92} />
    </>
  );
}

const ART = [Sun, Fish, Elephant, Feather];

/** The emblem as a group in a -24..24 box, for use inside another SVG. */
export function EmblemArt({ seat, mood = 'calm' }: { seat: Seat; mood?: Mood }): ReactNode {
  const Art = ART[seat % 4];
  return <Art mood={mood} />;
}

export const Emblem: FC<{ seat: Seat; size?: number; mood?: Mood }> = ({ seat, size = 48, mood = 'calm' }) => (
  <svg width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
    <EmblemArt seat={seat} mood={mood} />
  </svg>
);
