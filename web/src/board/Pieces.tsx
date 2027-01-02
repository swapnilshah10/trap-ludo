// Tokens, and the mark of the trap being hidden.
import { memo } from 'react';
import type { Seat, TrapKind } from '../net/protocol';
import { EmblemArt, seatColour, Silhouette, seatDeep } from './Emblem';
import { cellPoint } from './geometry';
import { TrapIconArt } from './TrapIcon';

/** A chunky toy head: the same face as the avatar, on a solid edge and a white rim, with its shadow on the board. */
export const TokenArt = memo(({ seat }: { seat: Seat }) => (
  <svg viewBox="-21.4 -20.4 42.8 42.8" aria-hidden="true">
    <g transform="translate(1.2 4.6)" fill="#000" stroke="#000" strokeWidth="5.5" strokeLinejoin="round" opacity=".26"><Silhouette seat={seat} /></g>
    <g fill="#fff" stroke="#fff" strokeWidth="5.5" strokeLinejoin="round">
      <Silhouette seat={seat} />
      <g transform="translate(0 3)"><Silhouette seat={seat} /></g>
    </g>
    <g transform="translate(0 3)" fill={seatDeep(seat)}><Silhouette seat={seat} /></g>
    <EmblemArt seat={seat} rim={false} />
  </svg>
));

/** The cell somebody is about to hide their trap on. Gone as soon as they confirm. */
export function TrapMark({ cell, me, kind, owner, shift = 0 }: { cell: number; me: Seat | null; kind?: TrapKind; owner?: Seat; shift?: number }) {
  const p = cellPoint(cell, me);
  return (
    <g transform={`translate(${p.x + shift} ${p.y + shift})`} data-trap-mark={cell}>
      <g key={cell} className="tl-plant">
        {owner === undefined ? <circle r=".66" fill="var(--surface)" /> : <circle r=".8" fill={seatColour(owner)} stroke="var(--surface)" strokeWidth=".12" />}
        <g transform="scale(.042)"><circle r="13.6" fill="#fff" /><TrapIconArt kind={kind ?? 'home'} /></g>
      </g>
    </g>
  );
}
