// Tokens, and the mark of the trap being hidden.
import { memo } from 'react';
import type { Seat, TrapKind } from '../net/protocol';
import { cellPoint } from './geometry';
import { tokenSrc } from './renders';
import { TrapIconArt } from './TrapIcon';

/** A medal with the crest of its owner, and the shadow that it throws on the board. */
export const TokenArt = memo(({ seat }: { seat: Seat }) => (
  <svg viewBox="-21 -20 42 42" aria-hidden="true">
    <circle r="20.5" cx="1.2" cy="2.6" fill="var(--tl-drop)" opacity=".5" /><circle r="20.3" cx=".6" cy="1.4" fill="var(--tl-drop)" />
    <image href={tokenSrc(seat)} x="-21" y="-21" width="42" height="42" />
  </svg>
));

/** The cell somebody is about to hide their trap on. Gone as soon as they confirm. */
export function TrapMark({ cell, me, kind }: { cell: number; me: Seat | null; kind?: TrapKind }) {
  const p = cellPoint(cell, me);
  return (
    <g transform={`translate(${p.x} ${p.y})`} data-trap-mark={cell}>
      <g key={cell} className="tl-plant">
        <circle r=".66" fill="var(--surface)" />
        <g transform="scale(.042)"><circle r="13.6" fill="#fff" /><TrapIconArt kind={kind ?? 'home'} /></g>
      </g>
    </g>
  );
}
