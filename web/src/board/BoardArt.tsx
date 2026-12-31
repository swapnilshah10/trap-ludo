// The printed board: everything that does not change during a game. Memoised,
// so animation steps never touch it.
import { type ReactNode, memo } from 'react';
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
  const size = GRID + 2 * MARGIN;
  return (
    <>
      <rect x={-MARGIN} y={-MARGIN} width={size} height={size} rx=".35" fill={INK} />
      <rect x={-MARGIN + 0.1} y={-MARGIN + 0.1} width={size - 0.2} height={size - 0.2} rx=".27" fill="var(--paper-deep)" />
      <rect x="-.08" y="-.08" width={GRID + 0.16} height={GRID + 0.16} rx=".06" fill={INK} />
      <rect width={GRID} height={GRID} fill="var(--tl-cell)" />
    </>
  );
}

function Yard({ seat, me, name, playing }: { seat: Seat; me: Seat | null; name: string; playing: boolean }) {
  const mid = turn({ x: 3, y: 12 }, quarterOf(seat, me));
  const p = platePoint(seat, me);
  const h = PLATE / 2;
  const label = clip(name);
  return (
    <>
      <rect x={mid.x - 3} y={mid.y - 3} width="6" height="6" fill={playing ? `var(--tl-tint-${seat})` : 'var(--tl-blank)'} stroke={INK} strokeWidth=".06" />
      {playing && (
        <>
          <rect x={p.x - h} y={p.y - h} width={PLATE} height={PLATE} rx=".45" fill={seatColour(seat)} stroke={INK} strokeWidth=".09" />
          <rect x={p.x - h + 0.24} y={p.y - h + 0.24} width={PLATE - 0.48} height={PLATE - 0.48} rx=".26" fill="var(--tl-cell)" />
          <g transform={`translate(${p.x} ${p.y - 0.88}) scale(.031)`}><EmblemArt seat={seat} /></g>
          {[0, 1].map((t) => {
            const s = progressPose(seat, t, -1, me);
            return <circle key={t} cx={s.x} cy={s.y} r=".5" fill={`var(--tl-tint-${seat})`} />;
          })}
          <text x={p.x} y={p.y + 1.37} textAnchor="middle" className="tl-name" fontSize={Math.min(0.62, 2.9 / (Math.max(1, label.length) * 0.52))}>{label}</text>
        </>
      )}
    </>
  );
}

function Cells({ me, playing }: { me: Seat | null; playing: Seat[] }) {
  const fills: ReactNode[] = [];
  const marks: ReactNode[] = [];
  const lines: ReactNode[] = [];
  const square = (key: string, x: number, y: number, fill?: string) => {
    if (fill) fills.push(<rect key={key} x={x - 0.5} y={y - 0.5} width="1" height="1" fill={fill} />);
    lines.push(<rect key={key} x={x - 0.5} y={y - 0.5} width="1" height="1" />);
  };
  for (let c = 0; c < TRACK; c++) {
    const p = cellPoint(c, me);
    const seat = sideOf(c);
    const start = offsetOf(c) === 0 && playing.includes(seat);
    square(`${c}`, p.x, p.y, start ? seatColour(seat) : undefined);
    // paper inside a coloured frame, so that a token of that colour stands out
    if (start) {
      marks.push(
        <g key={c} transform={`translate(${p.x} ${p.y})`}>
          <rect x="-.34" y="-.34" width=".68" height=".68" rx=".1" fill="var(--tl-cell)" />
          <g transform="scale(.029)"><Glyph seat={seat} fill={seatColour(seat)} /></g>
        </g>,
      );
    }
  }
  for (const seat of SEATS) {
    for (let i = 0; i < 5; i++) {
      const p = columnPoint(seat, i, me);
      square(`h${seat}${i}`, p.x, p.y, playing.includes(seat) ? seatColour(seat) : 'var(--tl-blank)');
    }
  }
  return (
    <>
      {fills}
      <g fill="none" stroke={INK} strokeWidth=".045" strokeOpacity=".5">{lines}</g>
      {marks}
    </>
  );
}

/** The goal: four triangles with a house in the middle. */
function Centre({ me, playing }: { me: Seat | null; playing: Seat[] }) {
  return (
    <>
      {SEATS.map((seat) => (
        <path key={seat} transform={`rotate(${quarterOf(seat, me) * 90} 7.5 7.5)`} d="M6 9H9L7.5 7.5Z"
          fill={playing.includes(seat) ? seatColour(seat) : 'var(--tl-blank)'} stroke={INK} strokeWidth=".07" strokeLinejoin="round" />
      ))}
      <g transform="translate(7.5 7.5)">
        <circle r=".55" fill={PAPER} stroke={INK} strokeWidth=".07" />
        <path d="M0-.36L.37-.02H.25V.3H.09V.08H-.09V.3H-.25V-.02H-.37Z" fill={INK} strokeLinejoin="round" />
      </g>
    </>
  );
}

interface Props { layoutKey: string; layout: Layout; me: Seat | null; seats: string; names: string }

/** `layoutKey`, `seats` and `names` are strings so that memo sees equal boards as equal. */
export const BoardArt = memo(({ me, seats, names }: Props) => {
  const labels = names.split('\n');
  const playing = seats.split(',').map(Number);
  return (
    <svg className="tl-art" viewBox={VIEWBOX} role="img" aria-label="Trap Ludo board">
      <Frame />
      {SEATS.map((s) => <Yard key={s} seat={s} me={me} name={labels[s] ?? ''} playing={playing.includes(s)} />)}
      <Cells me={me} playing={playing} />
      <Centre me={me} playing={playing} />
    </svg>
  );
}, (a, b) => a.layoutKey === b.layoutKey && a.me === b.me && a.seats === b.seats && a.names === b.names);
