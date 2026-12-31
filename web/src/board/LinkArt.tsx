// Snakes and bamboo ladders, drawn along the curves of links.ts. Each one has a
// quiet part (body or rails) and the end where a slide starts, which stays at
// full strength because it is what a player has to find.
import { memo } from 'react';
import type { Layout, Seat } from '../net/protocol';
import { type Pt, cellPoint, offsetOf } from './geometry';
import { heading, linkPath } from './links';

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';
const n = (v: number) => v.toFixed(3);
const poly = (pts: Pt[], close = false) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('') + (close ? 'Z' : '');
const side = (p: Pt, h: Pt, off: number): Pt => ({ x: p.x - h.y * off, y: p.y + h.x * off });
const angle = (h: Pt) => (Math.atan2(h.y, h.x) * 180) / Math.PI;

export interface LinkRef { kind: 'snake' | 'ladder'; from: number; to: number }
type Part = 'body' | 'ends';
interface Props { from: number; to: number; me: Seat | null; part: Part }

export const linkId = (l: LinkRef) => `${l.kind}-${l.from}`;
export const linksOf = (layout: Layout): LinkRef[] => [
  ...layout.ladders.map(([from, to]) => ({ kind: 'ladder', from, to }) as const),
  ...layout.snakes.map(([from, to]) => ({ kind: 'snake', from, to }) as const),
];

const Snake = memo(({ from, to, me, part }: Props) => {
  const path = linkPath(from, to, 'snake', me);
  const last = path.length - 1;
  const colour = 'var(--tl-leaf)';

  if (part === 'body') {
    const width = (i: number) => {
      const t = i / last;
      return 0.19 * (t < 0.55 ? 1 : 1 - 0.72 * ((t - 0.55) / 0.45) ** 1.2);
    };
    const left = path.map((p, i) => side(p, heading(path, i), width(i)));
    const right = path.map((p, i) => side(p, heading(path, i), -width(i)));
    const body = poly([...left, ...right.reverse()], true);
    const spots = [];
    for (let i = 7; i < last - 8; i += 6) spots.push(<circle key={i} cx={n(path[i].x)} cy={n(path[i].y)} r={n(width(i) * 0.42)} />);
    return (
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d={body} fill={PAPER} stroke={PAPER} strokeWidth=".24" />
        <path d={body} fill={colour} stroke={INK} strokeWidth=".06" />
        <g fill="var(--tl-lime)">{spots}</g>
      </g>
    );
  }

  const head = 'M-.42-.2C-.24-.44 .1-.42 .3-.25 .47-.12 .47 .12 .3 .25 .1 .42-.24 .44-.42 .2Z';
  const tongue = 'M.36 0H.58M.58 0L.7-.09M.58 0L.7 .09';
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <g transform={`translate(${n(path[0].x)} ${n(path[0].y)}) rotate(${n(angle(heading(path, 1)) + 180)})`}>
        <path d={tongue} fill="none" stroke={PAPER} strokeWidth=".2" />
        <path d={tongue} fill="none" stroke="var(--seat-0)" strokeWidth=".08" />
        <path d={head} fill={PAPER} stroke={PAPER} strokeWidth=".2" />
        <path d={head} fill={colour} stroke={INK} strokeWidth=".07" />
        {[-1, 1].map((m) => (
          <g key={m}>
            <circle cx=".06" cy={0.2 * m} r=".135" fill={PAPER} stroke={INK} strokeWidth=".045" />
            <circle cx=".1" cy={0.19 * m} r=".065" fill={INK} />
          </g>
        ))}
      </g>
    </g>
  );
});

/** Two bamboo poles with rungs. The foot is drawn again at full strength. */
const Ladder = memo(({ from, to, me, part }: Props) => {
  const path = linkPath(from, to, 'ladder', me);
  const last = path.length - 1;
  const OFF = 0.23;
  const [a, b] = part === 'body' ? [0, last] : [0, 5];
  const some = path.slice(a, b + 1);
  const rails = [OFF, -OFF].map((o) => poly(some.map((p, i) => side(p, heading(path, i + a), o)))).join('');
  let rungs = '';
  for (let i = 3; i <= Math.min(b, last - 2); i += 5) {
    const h = heading(path, i);
    rungs += poly([side(path[i], h, OFF), side(path[i], h, -OFF)]);
  }
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={rails} stroke={PAPER} strokeWidth=".32" />
      <path d={rungs} stroke={INK} strokeWidth=".17" />
      <path d={rungs} stroke="var(--tl-bamboo)" strokeWidth=".075" />
      <path d={rails} stroke={INK} strokeWidth=".2" />
      <path d={rails} stroke="var(--tl-bamboo)" strokeWidth=".1" />
    </g>
  );
});

const Piece = ({ link, me, part }: { link: LinkRef; me: Seat | null; part: Part }) =>
  (link.kind === 'snake' ? <Snake from={link.from} to={link.to} me={me} part={part} />
    : <Ladder from={link.from} to={link.to} me={me} part={part} />);

/** Safe cells. */
function Stars({ layout, me }: { layout: Layout; me: Seat | null }) {
  return (
    <>
      {layout.safe.filter((c) => offsetOf(c) !== 0).map((c) => {
        const p = cellPoint(c, me);
        return (
          <path key={c} transform={`translate(${p.x} ${p.y})`}
            d="M0-.36L.1-.13 .34-.11 .16 .05 .21 .29 0 .16-.21 .29-.16 .05-.34-.11-.1-.13Z"
            fill="var(--tl-star)" stroke={INK} strokeWidth=".045" strokeLinejoin="round" />
        );
      })}
    </>
  );
}

const AllLinks = memo(({ layout, me }: { layoutKey: string; layout: Layout; me: Seat | null }) => {
  const links = linksOf(layout);
  return (
    <>
      <g className="tl-bodies">{links.map((l) => <Piece key={linkId(l)} link={l} me={me} part="body" />)}</g>
      <Stars layout={layout} me={me} />
      <g className="tl-ends">{links.map((l) => <Piece key={linkId(l)} link={l} me={me} part="ends" />)}</g>
    </>
  );
}, (a, b) => a.layoutKey === b.layoutKey && a.me === b.me);

export type Strength = 'full' | 'calm' | 'quiet';

/**
 * All slides, with some of them picked out. `calm` holds the bodies back while
 * a player chooses; `quiet` holds back everything except `lit`.
 */
export function Links({ layoutKey, layout, me, strength, lit, viewBox }: {
  layoutKey: string; layout: Layout; me: Seat | null; strength: Strength; lit: LinkRef[]; viewBox: string;
}) {
  return (
    <svg className={`tl-art tl-links is-${strength}`} viewBox={viewBox} aria-hidden="true">
      <AllLinks layoutKey={layoutKey} layout={layout} me={me} />
      {lit.map((l) => (
        <g key={linkId(l)} data-lit={linkId(l)}>
          <Piece link={l} me={me} part="body" />
          <Piece link={l} me={me} part="ends" />
        </g>
      ))}
    </svg>
  );
}
