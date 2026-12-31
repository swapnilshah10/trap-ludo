// The printed board: everything that does not change during a game. Memoised,
// so animation steps never touch it.
import { memo } from 'react';
import type { Layout, Seat } from '../net/protocol';
import { EmblemArt, Glyph, seatColour } from './Emblem';
import { GRID, PLATE, TRACK, cellPoint, columnPoint, offsetOf, platePoint, progressPose, quarterOf, sideOf, turn } from './geometry';

export const MARGIN = 0.42;
export const VIEWBOX = `${-MARGIN} ${-MARGIN} ${GRID + 2 * MARGIN} ${GRID + 2 * MARGIN}`;

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';
const SEATS: Seat[] = [0, 1, 2, 3];

const clip = (name: string) => ([...name].length > 11 ? `${[...name].slice(0, 10).join('')}…` : name);

function Frame() {
  const teeth: string[] = [];
  for (let i = 0; i < 30; i++) teeth.push(`M${i * 0.5} -.07L${i * 0.5 + 0.25} -.33 ${i * 0.5 + 0.5} -.07Z`);
  return (
    <>
      <rect x={-MARGIN} y={-MARGIN} width={GRID + 2 * MARGIN} height={GRID + 2 * MARGIN} rx=".3" fill={INK} />
      {[0, 1, 2, 3].map((q) => (
        <path key={q} d={teeth.join('')} fill={q % 2 ? 'var(--seat-2)' : 'var(--seat-0)'} transform={`rotate(${q * 90} 7.5 7.5)`} />
      ))}
      {[[-0.2, -0.2], [15.2, -0.2], [15.2, 15.2], [-0.2, 15.2]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r=".13" fill={PAPER} />
      ))}
      <rect width={GRID} height={GRID} fill={PAPER} />
    </>
  );
}

function Yard({ seat, me, name, playing }: { seat: Seat; me: Seat | null; name: string; playing: boolean }) {
  const q = quarterOf(seat, me);
  const mid = turn({ x: 3, y: 12 }, q);
  const p = platePoint(seat, me);
  const h = PLATE / 2;
  const label = playing ? clip(name) : 'Empty';
  const leaves = [];
  // sprigs printed on the strip between plate and track
  for (const [x, y, r] of [[0.5, 9.7, 20], [5.35, 14.4, -70], [4.6, 13.5, 100], [5.5, 9.55, 200]]) {
    const at = turn({ x, y }, q);
    leaves.push(<path key={`${x}`} transform={`translate(${at.x} ${at.y}) rotate(${r + q * 90})`}
      d="M0 .42C.02 .1 0-.1 0-.4M0 .2Q-.34 .16-.34-.12-.04-.1 0 .2M0 .05Q.34 0 .34-.28 .04-.24 0 .05M0-.12Q-.2-.2-.12-.44 .1-.36 0-.12"
      fill={PAPER} stroke={PAPER} strokeWidth=".05" opacity=".5" />);
  }
  return (
    <>
      <rect x={mid.x - 3 + 0.05} y={mid.y - 3 + 0.05} width="5.95" height="5.95" fill={playing ? seatColour(seat) : 'var(--paper-deep)'} />
      <rect x={mid.x - 3} y={mid.y - 3} width="6" height="6" fill="none" stroke={INK} strokeWidth=".1" />
      {leaves}
      <rect x={p.x - h} y={p.y - h} width={PLATE} height={PLATE} rx=".45" fill={PAPER} stroke={INK} strokeWidth=".1" />
      <rect x={p.x - h + 0.17} y={p.y - h + 0.17} width={PLATE - 0.34} height={PLATE - 0.34} rx=".3" fill="none" stroke={seatColour(seat)} strokeWidth=".07" />
      <g transform={`translate(${p.x} ${p.y - 0.94}) scale(.034)`} opacity={playing ? 1 : 0.4}><EmblemArt seat={seat} /></g>
      {playing && [0, 1].map((t) => {
        const s = progressPose(seat, t, -1, me);
        return <circle key={t} cx={s.x} cy={s.y} r=".55" fill="var(--paper-deep)" stroke={INK} strokeWidth=".06" strokeDasharray=".16 .12" />;
      })}
      <text x={p.x} y={p.y + 1.42} textAnchor="middle" className="tl-name" fontSize={Math.min(0.66, 3 / (label.length * 0.52))}>{label}</text>
    </>
  );
}

function Cells({ layout, me }: { layout: Layout; me: Seat | null }) {
  const fills = [];
  const marks = [];
  const lines = [];
  for (let c = 0; c < TRACK; c++) {
    const p = cellPoint(c, me);
    const seat = sideOf(c);
    const start = offsetOf(c) === 0;
    const ladder = layout.ladders.some(([a]) => a === c);
    const snake = layout.snakes.some(([a]) => a === c);
    const fill = start ? seatColour(seat) : ladder ? 'var(--tl-bamboo)' : snake ? 'var(--tl-blush)' : null;
    if (fill) fills.push(<rect key={c} x={p.x - 0.46} y={p.y - 0.46} width="1" height="1" fill={fill} />);
    if (start) {
      // paper inside a coloured frame, so that a token of that colour stands out
      marks.push(
        <g key={c} transform={`translate(${p.x} ${p.y})`}>
          <rect x="-.33" y="-.33" width=".66" height=".66" rx=".1" fill={PAPER} />
          <g transform="scale(.029)"><Glyph seat={seat} fill={seatColour(seat)} /></g>
        </g>,
      );
    }
    lines.push(<rect key={c} x={p.x - 0.5} y={p.y - 0.5} width="1" height="1" />);
  }
  for (const seat of SEATS) {
    for (let i = 0; i < 5; i++) {
      const p = columnPoint(seat, i, me);
      fills.push(<rect key={`h${seat}${i}`} x={p.x - 0.46} y={p.y - 0.46} width="1" height="1" fill={seatColour(seat)} />);
      lines.push(<rect key={`h${seat}${i}`} x={p.x - 0.5} y={p.y - 0.5} width="1" height="1" />);
    }
  }
  return (
    <>
      {fills}
      <g fill="none" stroke={INK} strokeWidth=".06">{lines}</g>
      {marks}
    </>
  );
}

function Centre({ me }: { me: Seat | null }) {
  return (
    <>
      {SEATS.map((seat) => (
        <g key={seat} transform={`rotate(${quarterOf(seat, me) * 90} 7.5 7.5)`}>
          <path d="M6.05 9.04H9.04L7.54 7.54Z" fill={seatColour(seat)} />
          <path d="M6 9H9L7.5 7.5Z" fill="none" stroke={INK} strokeWidth=".09" strokeLinejoin="round" />
        </g>
      ))}
      <g transform="translate(7.5 7.5)">
        <circle r=".56" fill={PAPER} stroke={INK} strokeWidth=".09" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 45})`} d="M0-.12Q-.16-.3 0-.48 .16-.3 0-.12Z" fill={i % 2 ? 'var(--seat-2)' : 'var(--seat-0)'} stroke={INK} strokeWidth=".035" />
        ))}
        <circle r=".13" fill={INK} />
      </g>
    </>
  );
}

interface Props { layoutKey: string; layout: Layout; me: Seat | null; seats: string; names: string }

/** `layoutKey`, `seats` and `names` are strings so that memo sees equal boards as equal. */
export const BoardArt = memo(({ layout, me, seats, names }: Props) => {
  const labels = names.split('\n');
  const playing = seats.split(',').map(Number);
  return (
    <svg className="tl-art" viewBox={VIEWBOX} role="img" aria-label="Trap Ludo board">
      <Frame />
      {SEATS.map((s) => <Yard key={s} seat={s} me={me} name={labels[s] ?? ''} playing={playing.includes(s)} />)}
      <Cells layout={layout} me={me} />
      <Centre me={me} />
      <rect width={GRID} height={GRID} fill="none" stroke={INK} strokeWidth=".12" />
    </svg>
  );
}, (a, b) => a.layoutKey === b.layoutKey && a.me === b.me && a.seats === b.seats && a.names === b.names);
