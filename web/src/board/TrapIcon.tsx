// One icon per trap type. The same badge is used on the flags, when placing and
// in the help texts: white on ink, so it never looks like a player's colour.
import type { FC, ReactNode } from 'react';
import type { TrapKind } from '../net/protocol';

const INK = 'var(--ink)';
const WHITE = '#fff';

const spoke = (turn: number) => (
  <path key={turn} transform={`rotate(${turn})`} d="M0 0V-7.4M-2.4-6.7L0-4.5 2.4-6.7" />
);

const SIGNS: Record<TrapKind, ReactNode> = {
  // steel jaws
  home: (
    <g fill={WHITE} stroke={WHITE} strokeWidth="1" strokeLinejoin="round">
      <path d="M-7.6-1.6C-7-9 7-9 7.6-1.6L5.2-4 3.2 .6 .9-4H-.9L-3.2 .6-5.2-4Z" />
      <path d="M-7.6 2.4C-7 9 7 9 7.6 2.4L5.6 4.6 0 1.6-5.6 4.6Z" />
    </g>
  ),
  // snowflake
  freeze: <g fill="none" stroke={WHITE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{[0, 60, 120, 180, 240, 300].map(spoke)}</g>,
  // two arrows that pass each other
  swap: (
    <path d="M-6.8-3.4H5.4M2-6.8L5.8-3.4 2 0M6.8 3.6H-5.4M-2 .2L-5.8 3.6-2 7" fill="none" stroke={WHITE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  ),
  // burglar's mask
  steal: (
    <path
      d="M-8-3.6C-5-5.4-2-4.6 0-3.2 2-4.6 5-5.4 8-3.6 8.6 1.4 6.6 4.8 3.8 4.8 1.8 4.8 1 2.6 0 2.6S-1.8 4.8-3.8 4.8C-6.6 4.8-8.6 1.4-8-3.6ZM-5.8-.2C-4.6-1.8-2.6-1.4-1.8 .6-3 1.8-5 1.6-5.8-.2ZM5.8-.2C4.6-1.8 2.6-1.4 1.8 .6 3 1.8 5 1.6 5.8-.2Z"
      fill={WHITE} fillRule="evenodd" stroke={WHITE} strokeWidth=".6" strokeLinejoin="round"
    />
  ),
};

/** The badge as a group in a -12..12 box, for use inside another SVG. */
export const TrapIconArt = ({ kind }: { kind: TrapKind }) => (
  <><circle r="11.4" fill={INK} stroke="var(--rim)" strokeWidth="1.1" />{SIGNS[kind]}</>
);

/** Decoration only: always put the name of the trap next to it or in a label. */
export const TrapIcon: FC<{ kind: TrapKind; size?: number }> = ({ kind, size = 24 }) => (
  <svg width={size} height={size} viewBox="-12 -12 24 24" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
    <TrapIconArt kind={kind} />
  </svg>
);
