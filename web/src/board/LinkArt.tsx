// Snakes and wooden ladders, drawn along the curves of links.ts. Each one has a
// quiet part (body or rails) and the end where a slide starts, which stays at
// full strength because it is what a player has to find.
import { memo } from 'react';
import type { Layout, Seat } from '../net/protocol';
import { type Pt, cellPoint, offsetOf } from './geometry';
import { heading, linkPath } from './links';
import { SNAKE_SRC } from './renders';

const DROP = 'var(--tl-drop)'; // the shadow on the board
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
      return 0.155 * (t < 0.55 ? 1 : 1 - 0.72 * ((t - 0.55) / 0.45) ** 1.2);
    };
    const left = path.map((p, i) => side(p, heading(path, i), width(i)));
    const right = path.map((p, i) => side(p, heading(path, i), -width(i)));
    const body = poly([...left, ...right.reverse()], true);
    const spots = [];
    for (let i = 7; i < last - 8; i += 5) {
      const h = heading(path, i);
      const [long, wide] = [0.13, width(i) * 0.62];
      const at = (k: number): Pt => ({ x: path[i].x + h.x * k, y: path[i].y + h.y * k });
      spots.push(<path key={i} d={poly([at(-long), side(path[i], h, wide), at(long), side(path[i], h, -wide)], true)} />);
    }
    const ridge = poly(path.slice(0, Math.round(last * 0.62)));
    const tail = poly(path.slice(Math.round(last * 0.6), last - 2));
    return (
      <g strokeLinejoin="round" strokeLinecap="round">
        <g fill={DROP} stroke={DROP}><path d={body} strokeWidth=".16" transform="translate(.07 .12)" opacity=".5" /><path d={body} strokeWidth=".06" transform="translate(.04 .08)" /></g>
        <path d={body} fill="#12261f" stroke="#12261f" strokeWidth=".05" />
        <path d={body} fill="#3d6253" transform="translate(-.012 -.022)" />
        <path d={ridge} fill="none" stroke="#5d8774" strokeWidth=".17" transform="translate(-.02 -.035)" opacity=".75" />
        <path d={tail} fill="none" stroke="#5d8774" strokeWidth=".07" transform="translate(-.014 -.024)" opacity=".7" />
        <path d={ridge} fill="none" stroke="#1d3a30" strokeWidth=".3" strokeDasharray=".025 .095" strokeLinecap="butt" opacity=".5" />
        <g fill="#15291f" stroke="#c9a04e" strokeWidth=".022">{spots}</g>
        <path d={ridge} fill="none" stroke="#dcebe2" strokeWidth=".035" transform="translate(-.045 -.075)" opacity=".5" />
      </g>
    );
  }

  return (
    <g transform={`translate(${n(path[0].x)} ${n(path[0].y)}) rotate(${n(angle(heading(path, 1)) + 180)})`} strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx=".03" cy=".05" rx=".44" ry=".3" fill={DROP} />
      <path d="M.4 0H.6M.6 0L.7-.08M.6 0L.7 .08" fill="none" className="tl-tongue" stroke="#a3281b" strokeWidth=".045" />
      <image className="tl-head" href={SNAKE_SRC} transform="rotate(90)" x="-.51" y="-.54" width="1.02" height="1.02" />
    </g>
  );
});

/** Two wooden rails with rungs. The foot is drawn again at full strength. */
const Ladder = memo(({ from, to, me, part }: Props) => {
  const path = linkPath(from, to, 'ladder', me);
  const last = path.length - 1;
  const OFF = 0.2;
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
      {part === 'body' && <g stroke={DROP}><path d={rails} strokeWidth=".16" transform="translate(.07 .12)" opacity=".5" /><path d={rails + rungs} strokeWidth=".11" transform="translate(.04 .08)" /></g>}
      <path d={rungs} stroke="#3f2611" strokeWidth=".11" />
      <path d={rungs} stroke="#a8763f" strokeWidth=".07" />
      <path d={rungs} stroke="#dcb47c" strokeWidth=".02" transform="translate(-.01 -.02)" />
      <path d={rails} stroke="#3f2611" strokeWidth=".15" />
      <path d={rails} stroke="#9c6a36" strokeWidth=".115" />
      <path d={rails} stroke="#c8935a" strokeWidth=".05" transform="translate(-.014 -.02)" />
      <path d={rails} stroke="#f0d3a4" strokeWidth=".016" transform="translate(-.028 -.034)" opacity=".8" />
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
          <path key={c} transform={`translate(${p.x} ${p.y})`} fill="var(--tl-star)" stroke="var(--tl-star)" strokeWidth=".1" strokeLinejoin="round"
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
