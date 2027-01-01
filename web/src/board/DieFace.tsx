import type { Seat } from '../net/protocol';
import { Glyph, glyphFill, seatDeep, toyColour } from './Emblem';

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/**
 * One face of a die in a -30..30 box, for use inside an SVG. It is white, or in
 * the player's colour while that player rolls. A player's one is their own head.
 */
export function DieFace({ seat, pips, on = false }: { seat: Seat | null; pips: number; on?: boolean }) {
  const own = seat !== null && on;
  const mark = seat === null || (!on && seat === 2) ? 'var(--ink)' : on ? glyphFill(seat) : seatDeep(seat);
  return (
    <>
      <rect x="-27" y="-23" width="54" height="52" rx="14" fill={own ? seatDeep(seat) : 'var(--paper-edge)'} />
      <rect x="-27" y="-28" width="54" height="52" rx="14" fill={own ? toyColour(seat) : 'var(--paper)'} />
      <g transform="translate(0 -2)" fill={mark}>
        {pips === 1 && seat !== null ? <g transform="scale(1.35)"><Glyph seat={seat} fill={mark} /></g>
          : (PIPS[pips] ?? []).map(([x, y]) => <circle key={`${x}${y}`} cx={x * 13} cy={y * 13} r="5" />)}
      </g>
    </>
  );
}
