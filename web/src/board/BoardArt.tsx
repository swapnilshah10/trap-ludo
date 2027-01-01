// The board itself: everything that does not change during a game. Memoised,
// so animation steps never touch it.
import { type ReactNode, memo } from 'react';
import { t as text } from '../i18n';
import type { Layout, Seat } from '../net/protocol';
import { Glyph, glyphFill, seatColour } from './Emblem';
import { GRID, PLATE, TRACK, cellPoint, columnPoint, offsetOf, platePoint, progressPose, quarterOf, sideOf, turn } from './geometry';

export const MARGIN = 0.42;
export const VIEWBOX = `${-MARGIN} ${-MARGIN} ${GRID + 2 * MARGIN} ${GRID + 2 * MARGIN}`;

const BOARD = 'var(--surface)';
const SEATS: Seat[] = [0, 1, 2, 3];

const clip = (name: string) => ([...name].length > 11 ? `${[...name].slice(0, 10).join('')}…` : name);

/** A square tile. Tiles float on the white board, so the grid needs no lines. */
const Tile = ({ x, y, fill = 'var(--raised)' }: { x: number; y: number; fill?: string }) => (
  <rect x={x - 0.46} y={y - 0.46} width=".92" height=".92" rx=".2" fill={fill} />
);

/** The same two-coloured badge on the cards of both partners. */
function TeamBadge({ seat, x, y }: { seat: Seat; x: number; y: number }) {
  const [a, b] = [seat % 2, (seat % 2) + 2];
  return (
    <g transform={`translate(${x} ${y})`} data-team={a}>
      <path d="M0-.46H-.62A.46 .46 0 0 0-.62 .46H0Z" fill={seatColour(a)} />
      <path d="M0-.46H.62A.46 .46 0 0 1 .62 .46H0Z" fill={seatColour(b)} />
      {[a, b].map((s, i) => <g key={s} transform={`translate(${i ? 0.5 : -0.5} .01) scale(.036)`}><Glyph seat={s} fill={glyphFill(s)} /></g>)}
    </g>
  );
}

function Yard({ seat, me, name, teams, pieces }: { seat: Seat; me: Seat | null; name: string; teams: boolean; pieces: number }) {
  const mid = turn({ x: 3, y: 12 }, quarterOf(seat, me));
  const p = platePoint(seat, me);
  const h = PLATE / 2;
  const label = clip(name);
  return (
    <>
      <rect x={mid.x - 2.94} y={mid.y - 2.94} width="5.88" height="5.88" rx=".85" fill={`var(--tint-${seat})`} />
      <rect x={p.x - h} y={p.y - h + 0.14} width={PLATE} height={PLATE} rx=".75" fill={seatColour(seat)} opacity=".35" />
      <rect x={p.x - h} y={p.y - h} width={PLATE} height={PLATE} rx=".75" fill="var(--tl-card)" />
      {Array.from({ length: pieces }, (_, t) => {
        const s = progressPose(seat, t, -1, me, pieces);
        return (
          <g key={t} transform={`translate(${s.x} ${s.y}) scale(${(0.0635 * s.s).toFixed(4)})`} opacity="var(--tl-ghost)"><Glyph seat={seat} fill={seatColour(seat)} /></g>
        );
      })}
      {teams && <TeamBadge seat={seat} x={p.x} y={p.y + 1.24} />}
      <text x={p.x} y={p.y - 0.72} textAnchor="middle" className="tl-name" fontSize={Math.min(0.74, 3.1 / (Math.max(1, label.length) * 0.54))}>{label}</text>
    </>
  );
}

function Cells({ me, playing }: { me: Seat | null; playing: Seat[] }) {
  const tiles: ReactNode[] = [];
  for (let c = 0; c < TRACK; c++) {
    const p = cellPoint(c, me);
    const seat = sideOf(c);
    const start = offsetOf(c) === 0 && playing.includes(seat);
    tiles.push(<Tile key={c} x={p.x} y={p.y} fill={start ? seatColour(seat) : undefined} />);
    if (start) tiles.push(<g key={`s${c}`} transform={`translate(${p.x} ${p.y}) scale(.034)`}><Glyph seat={seat} fill={glyphFill(seat)} /></g>);
  }
  for (const seat of SEATS) {
    for (let i = 0; i < 5; i++) {
      const p = columnPoint(seat, i, me);
      tiles.push(<Tile key={`h${seat}${i}`} x={p.x} y={p.y} fill={playing.includes(seat) ? seatColour(seat) : undefined} />);
    }
  }
  return <>{tiles}</>;
}

/** The goal: four triangles with a house in the middle. */
function Centre({ me, playing }: { me: Seat | null; playing: Seat[] }) {
  return (
    <>
      {SEATS.map((seat) => {
        const fill = playing.includes(seat) ? seatColour(seat) : 'var(--raised)';
        return (
          <path key={seat} transform={`rotate(${quarterOf(seat, me) * 90} 7.5 7.5)`} d="M6.33 8.82H8.67L7.5 7.65Z"
            fill={fill} stroke={fill} strokeWidth=".24" strokeLinejoin="round" />
        );
      })}
      <g transform="translate(7.5 7.5)">
        <circle r=".62" fill="#fff" />
        <path d="M0-.3L.32-.02H.22V.27H.08V.09H-.08V.27H-.22V-.02H-.32Z" fill="var(--ink)" stroke="var(--ink)" strokeWidth=".07" strokeLinejoin="round" />
      </g>
    </>
  );
}

interface Props { layoutKey: string; layout: Layout; me: Seat | null; seats: string; names: string; teams: boolean; pieces: number }

/** `layoutKey`, `seats` and `names` are strings so that memo sees equal boards as equal. */
export const BoardArt = memo(({ me, seats, names, teams, pieces }: Props) => {
  const labels = names.split('\n');
  const playing = seats.split(',').map(Number);
  return (
    <svg className="tl-art" viewBox={VIEWBOX} role="img" aria-label={text('Trap Ludo board')}>
      <rect x={-MARGIN} y={-MARGIN} width={GRID + 2 * MARGIN} height={GRID + 2 * MARGIN} rx="1.1" fill={BOARD} />
      {playing.map((s) => <Yard key={s} seat={s} me={me} name={labels[s] ?? ''} teams={teams} pieces={pieces} />)}
      <Cells me={me} playing={playing} />
      <Centre me={me} playing={playing} />
    </svg>
  );
}, (a, b) => a.layoutKey === b.layoutKey && a.me === b.me && a.seats === b.seats && a.names === b.names && a.teams === b.teams && a.pieces === b.pieces);
