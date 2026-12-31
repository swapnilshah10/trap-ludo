// Tokens and trap markers.
import { memo } from 'react';
import type { Seat } from '../net/protocol';
import { Glyph, glyphFill, seatColour } from './Emblem';
import { cellPoint } from './geometry';

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';

/** A flat printed counter with a paper rim, so that it stands out on every colour. */
export const TokenArt = memo(({ seat }: { seat: Seat }) => (
  <svg viewBox="-11.6 -11.6 23.2 23.2" aria-hidden="true">
    <path d="M-11.9-.3A11.9 11.9 0 0 1 11.9-.3V1.5A11.9 11.9 0 0 1-11.9 1.5Z" fill={PAPER} />
    <circle cy="1.5" r="10.6" fill={INK} />
    <circle cy="-.3" r="10.6" fill={INK} />
    <circle cx=".3" r="9.1" fill={seatColour(seat)} />
    {seat === 3 ? (
      // the feather keeps its marigold and teal eye: it is hard to read in one colour
      <g transform="translate(0 -.3) rotate(35) scale(.8)">
        <Glyph seat={seat} fill={PAPER} upright />
        <circle cy="-4" r="3.9" fill="var(--seat-2)" />
        <circle cy="-3.6" r="2.1" fill={INK} />
      </g>
    ) : (
      <g transform="translate(0 -.3) scale(.76)"><Glyph seat={seat} fill={glyphFill(seat)} /></g>
    )}
  </svg>
));

// The flag outline differs per owner, so owners are not told apart by colour alone.
const FLAGS = [
  'M0-.44L.46-.27 0-.1Z', // sun: pennant
  'M0-.44H.46L.32-.27 .46-.1H0Z', // fish: swallowtail
  'M0-.44H.42V-.1H0Z', // elephant: square
  'M0-.44H.24C.5-.44 .5-.1 .24-.1H0Z', // peacock: round
];

export interface Marker { key: string; owner: Seat; cell: number; real: boolean | null; fresh?: boolean }

// Flag positions (foot of the pole) for 1 to 4 markers on a cell.
const SPOTS: [number, number, number][][] = [
  [[-0.16, 0.24, 1]],
  [[-0.38, 0.12, 0.84], [0.04, 0.3, 0.84]],
  [[-0.4, 0, 0.78], [0.06, 0, 0.78], [-0.16, 0.38, 0.78]],
  [[-0.42, 0, 0.76], [0.06, 0, 0.76], [-0.42, 0.4, 0.76], [0.06, 0.4, 0.76]],
];

const Flag = ({ owner }: { owner: Seat }) => (
  <g strokeLinejoin="round" strokeLinecap="round">
    <path d={`M0 .04V-.44${FLAGS[owner % 4]}`} fill="none" stroke={PAPER} strokeWidth=".2" />
    <path d={FLAGS[owner % 4]} fill={seatColour(owner)} stroke={INK} strokeWidth=".06" />
    <path d="M0 .04V-.46" stroke={INK} strokeWidth=".085" />
  </g>
);

function Pit({ real }: { real: boolean }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <ellipse cy=".25" rx=".45" ry=".21" fill={INK} />
      {real ? (
        // tooth mark: only ever drawn for the owner
        <>
          <path d="M-.4 .2L-.27 .38-.14 .15 0 .39 .14 .15 .27 .38 .4 .2 .3 .1Q0-.02-.3 .1Z" fill={PAPER} stroke={INK} strokeWidth=".035" />
          <path d="M-.3 .43L-.2 .31-.1 .45M.1 .45L.2 .31 .3 .43" fill={PAPER} stroke={PAPER} strokeWidth=".03" />
        </>
      ) : (
        <>
          <ellipse cy=".225" rx=".385" ry=".155" fill="var(--tl-thatch)" />
          <path d="M-.3 .18L.12 .35M-.14 .1L.3 .28M.3 .16L-.12 .35M.12 .1L-.3 .28" stroke={INK} strokeWidth=".045" />
        </>
      )}
    </g>
  );
}

/** Covered pits with owner flags. Real and fake are drawn alike unless `real` is true. */
export const Markers = memo(({ markers, me, vanishing }: { markers: Marker[]; me: Seat | null; vanishing: string }) => {
  const cells = new Map<number, Marker[]>();
  for (const m of markers) cells.set(m.cell, [...(cells.get(m.cell) ?? []), m]);
  const gone = vanishing.split(',');
  return (
    <>
      {[...cells].map(([cell, list]) => {
        const p = cellPoint(cell, me);
        const sorted = [...list].sort((a, b) => a.owner - b.owner);
        const spots = SPOTS[Math.min(sorted.length, 4) - 1];
        return (
          <g key={cell} transform={`translate(${p.x} ${p.y})`} data-markers={sorted.length}>
            <g className={sorted.every((m) => gone.includes(m.key)) ? 'tl-vanish' : 'tl-plant'}>
              <Pit real={sorted.some((m) => m.real === true)} />
            </g>
            {sorted.map((m, i) => {
              const [x, y, s] = spots[Math.min(i, 3)];
              return (
                <g key={m.key} transform={`translate(${x} ${y}) scale(${s})`}>
                  <g className={gone.includes(m.key) ? 'tl-vanish' : 'tl-plant'}><Flag owner={m.owner} /></g>
                </g>
              );
            })}
            {/* flags of three or four owners hide the pit, so the tooth mark moves to the front */}
            {sorted.length > 2 && sorted.some((m) => m.real === true) && (
              <path d="M-.46 .34H.46L.31 .6 .155 .4 0 .62-.155 .4-.31 .6Z" fill={PAPER} stroke={INK} strokeWidth=".06" strokeLinejoin="round" />
            )}
          </g>
        );
      })}
    </>
  );
});
