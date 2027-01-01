import type { Seat } from '../net/protocol';
import { dieSrc } from './renders';

/** One face of a die in a -30..30 box, for use inside an SVG. */
export const DieFace = ({ seat, pips }: { seat: Seat | null; pips: number }) => (
  <svg x="-30" y="-30" width="60" height="60" viewBox={`${(pips - 1) * 60} 0 60 60`} overflow="hidden" style={{ overflow: 'hidden' }}>
    <image href={dieSrc(seat)} width="360" height="60" />
  </svg>
);
