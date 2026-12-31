// Snakes and bamboo ladders, drawn along the curves of links.ts. Each one has a
// quiet part (body or rails) and its two ends, which stay at full strength
// because they are what a player has to find.
import { memo } from 'react';
import type { Layout, Seat } from '../net/protocol';
import { type Pt, cellPoint, offsetOf } from './geometry';
import { heading, linkPath } from './links';

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';
const GAP = 0.13; // paper left free on both sides of whatever passes on top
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
  const long = offsetOf(from) === 12;
  const colour = long ? 'var(--night)' : 'var(--tl-leaf)';

  if (part === 'body') {
    const thick = long ? 0.18 : 0.165;
    const width = (i: number) => {
      const t = i / last;
      return thick * (t < 0.6 ? 1 : 1 - 0.7 * ((t - 0.6) / 0.4) ** 1.3);
    };
    const left = path.map((p, i) => side(p, heading(path, i), width(i)));
    const right = path.map((p, i) => side(p, heading(path, i), -width(i)));
    const body = poly([...left, ...right.reverse()], true);
    const marks = [];
    for (let i = 6; i < last - 3; i += 4) {
      const p = path[i];
      marks.push(
        <path key={i} transform={`translate(${n(p.x)} ${n(p.y)}) rotate(${n(angle(heading(path, i)))}) scale(${n(width(i))})`}
          d={long ? 'M-.85 0L0-.62 .85 0 0 .62Z' : 'M-.4-.92Q.5 0-.4 .92L.2 .92Q1.1 0 .2-.92Z'}
          fill={long ? PAPER : 'var(--seat-2)'} />,
      );
    }
    return (
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d={body} fill={PAPER} stroke={PAPER} strokeWidth={2 * GAP} />
        <path d={body} fill={colour} stroke={INK} strokeWidth=".06" />
        {marks}
      </g>
    );
  }

  const tip = path[last];
  const head = 'M-.42-.2C-.24-.44 .1-.42 .3-.25 .47-.12 .47 .12 .3 .25 .1 .42-.24 .44-.42 .2Z';
  const tongue = 'M.36 0H.6M.6 0L.74-.1M.6 0L.74 .1';
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <g transform={`translate(${n(tip.x)} ${n(tip.y)}) rotate(${n(angle(heading(path, last)))})`} fill={colour} stroke={INK} strokeWidth=".055">
        <path d="M-.24 0H.2" stroke={PAPER} strokeWidth=".44" />
        <circle cx="-.18" r=".1" /><circle cx="0" r=".15" /><circle cx=".2" r=".1" fill="var(--seat-0)" />
      </g>
      <g transform={`translate(${n(path[0].x)} ${n(path[0].y)}) rotate(${n(angle(heading(path, 1)) + 180)})`}>
        <path d={tongue} fill="none" stroke={PAPER} strokeWidth=".2" />
        <path d={tongue} fill="none" stroke="var(--seat-0)" strokeWidth=".085" />
        <path d={head} fill={PAPER} stroke={PAPER} strokeWidth=".2" />
        <path d={head} fill={colour} stroke={INK} strokeWidth=".075" />
        <path d="M-.34 0L-.12-.12 .06 0-.12 .12Z" fill="var(--seat-2)" />
        {[-1, 1].map((m) => (
          <g key={m}>
            <circle cx=".08" cy={0.21 * m} r=".125" fill={PAPER} stroke={INK} strokeWidth=".05" />
            <circle cx=".12" cy={0.2 * m} r=".058" fill={INK} />
          </g>
        ))}
        <path d="M.33-.06h.01M.33 .06h.01" stroke={PAPER} strokeWidth=".05" />
      </g>
    </g>
  );
});

// The long ladder is bamboo poles tied with rope. The short one is a rope
// ladder with bamboo rungs, so the two differ in colour and in outline.
const Ladder = memo(({ from, to, me, part }: Props) => {
  const path = linkPath(from, to, 'ladder', me);
  const last = path.length - 1;
  const rope = offsetOf(from) === 1;
  const off = rope ? 0.17 : 0.2;
  const every = rope ? 3 : 5;
  const rail = (k: number, a: number, b: number) =>
    poly(path.slice(a, b + 1).map((p, i) => side(p, heading(path, i + a), k * off)));
  const draw = (a: number, b: number) => {
    const rails = rail(1, a, b) + rail(-1, a, b);
    const rungs = [];
    for (let i = rope ? 2 : 3; i <= last - 2; i += every) if (i >= a && i <= b) rungs.push(i);
    const reach = off + (rope ? 0.09 : 0.04);
    const rungD = rungs.map((i) => {
      const h = heading(path, i);
      return poly([side(path[i], h, reach), side(path[i], h, -reach)]);
    }).join('');
    const band = poly(path.slice(a, b + 1));
    return (
      <>
        <path d={band} stroke={PAPER} strokeWidth={2 * (off + 0.09 + GAP * 0.8)} strokeLinecap="butt" />
        {rope ? (
          <>
            <path d={rails} stroke={INK} strokeWidth=".16" />
            <path d={rails} stroke="var(--tl-rope)" strokeWidth=".085" />
            <path d={rungD} stroke={INK} strokeWidth=".19" />
            <path d={rungD} stroke="var(--tl-bamboo)" strokeWidth=".095" />
          </>
        ) : (
          <>
            <path d={rungD} stroke={INK} strokeWidth=".15" />
            <path d={rungD} stroke="var(--tl-cane)" strokeWidth=".06" />
            <path d={rails} stroke={INK} strokeWidth=".21" />
            <path d={rails} stroke="var(--tl-bamboo)" strokeWidth=".115" />
            <path stroke="var(--tl-rope)" strokeWidth=".09" d={rungs.flatMap((i) => [1, -1].map((k) => {
              const h = heading(path, i);
              const p = side(path[i], h, k * off);
              return poly([side(p, h, 0.07), side(p, h, -0.07)]);
            })).join('')} />
          </>
        )}
      </>
    );
  };
  // On the short ladder the arrow sits at the edge of the cell, where a marker leaves
  // it visible. On the long one a snake's tongue is in that place.
  const tip = rope ? last - 3 : last;
  const top = path[tip];
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {part === 'body' ? draw(0, last) : (
        <>
          {draw(0, 5)}
          <path transform={`translate(${n(top.x)} ${n(top.y)}) rotate(${n(angle(heading(path, tip)))})`}
            d="M-.2-.3L.3 0-.2 .3Z" fill={PAPER} stroke={PAPER} strokeWidth=".24" />
          <path transform={`translate(${n(top.x)} ${n(top.y)}) rotate(${n(angle(heading(path, tip)))})`}
            d="M-.2-.3L.3 0-.2 .3Z" fill={rope ? 'var(--tl-rope)' : 'var(--tl-bamboo)'} stroke={INK} strokeWidth=".08" />
        </>
      )}
    </g>
  );
});

const Piece = ({ link, me, part }: { link: LinkRef; me: Seat | null; part: Part }) =>
  (link.kind === 'snake' ? <Snake from={link.from} to={link.to} me={me} part={part} />
    : <Ladder from={link.from} to={link.to} me={me} part={part} />);

/** Safe cells. Printed over whatever passes them. */
function Stars({ layout, me }: { layout: Layout; me: Seat | null }) {
  return (
    <>
      {layout.safe.filter((c) => offsetOf(c) !== 0).map((c) => {
        const p = cellPoint(c, me);
        return (
          <g key={c} transform={`translate(${p.x} ${p.y})`}>
            <circle r=".43" fill={PAPER} stroke={INK} strokeWidth=".07" />
            <path d="M0-.36L.1-.13 .34-.11 .16 .05 .21 .29 0 .16-.21 .29-.16 .05-.34-.11-.1-.13Z"
              fill="var(--seat-2)" stroke={INK} strokeWidth=".06" strokeLinejoin="round" />
          </g>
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
