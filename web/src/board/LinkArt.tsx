// Snakes and wooden ladders, drawn along the curves of links.ts. Each one has a
// quiet part (body or rails) and the end where a slide starts, which stays at
// full strength because it is what a player has to find.
import { memo } from 'react';
import type { Layout, Seat } from '../net/protocol';
import { type Pt, cellPoint, offsetOf } from './geometry';
import { heading, linkPath } from './links';

const WHITE = '#fff';
const GAP = 'var(--surface)'; // keeps a slide apart from what lies under it
const SKIN = 'var(--snake)';
const EDGE = 'var(--tl-snake-deep)';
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
        <path d={body} fill={GAP} stroke={GAP} strokeWidth=".26" />
        <path d={body} fill={EDGE} transform="translate(0 .07)" />
        <path d={body} fill={SKIN} />
        <g fill="var(--snake-spot)">{spots}</g>
      </g>
    );
  }

  const head = 'M-.44-.17C-.3-.4 0-.46 .22-.36 .5-.24 .5 .24 .22 .36 0 .46-.3 .4-.44 .17Z';
  const tongue = 'M.4 0H.6M.6 0L.7-.08M.6 0L.7 .08';
  return (
    <g transform={`translate(${n(path[0].x)} ${n(path[0].y)}) rotate(${n(angle(heading(path, 1)) + 180)})`} strokeLinejoin="round" strokeLinecap="round">
      <path d={head} fill={GAP} stroke={GAP} strokeWidth=".2" />
      <path d={tongue} fill="none" stroke="var(--seat-0)" strokeWidth=".08" />
      <path d={head} fill={SKIN} />
      {[-1, 1].map((m) => (
        <g key={m}>
          <circle cx="-.02" cy={0.21 * m} r=".155" fill={WHITE} />
          <circle cx=".03" cy={0.2 * m} r=".09" fill="var(--ink)" />
          <circle cx=".06" cy={0.2 * m - 0.03} r=".03" fill={WHITE} />
          <circle cx=".34" cy={0.07 * m} r=".025" fill={EDGE} />
        </g>
      ))}
    </g>
  );
});

/** Two wooden rails with rungs. The foot is drawn again at full strength. */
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
      <path d={rails} stroke={GAP} strokeWidth=".32" />
      <path d={rungs} stroke="var(--tl-wood-deep)" strokeWidth=".13" />
      <path d={rails} stroke="var(--tl-wood-deep)" strokeWidth=".17" transform="translate(0 .06)" />
      <path d={rails} stroke="var(--tl-wood)" strokeWidth=".17" />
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
          <path key={c} transform={`translate(${p.x} ${p.y})`} fill="var(--line-strong)" stroke="var(--line-strong)" strokeWidth=".1" strokeLinejoin="round"
            d="M0-.3L.085-.11 .29-.09 .137 .045 .18 .245 0 .14-.18 .245-.137 .045-.29-.09-.085-.11Z" />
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
