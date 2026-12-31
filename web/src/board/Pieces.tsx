// Tokens and trap markers.
import { memo } from 'react';
import type { Seat, TrapKind } from '../net/protocol';
import { EmblemArt, Silhouette, seatColour, seatDeep } from './Emblem';
import { cellPoint } from './geometry';
import { TrapIconArt } from './TrapIcon';

const INK = 'var(--ink)';
const WHITE = '#fff';

/** A chunky toy head: the same face as the avatar, on a solid edge and a white rim. */
export const TokenArt = memo(({ seat }: { seat: Seat }) => (
  <svg viewBox="-21.4 -20.4 42.8 42.8" aria-hidden="true">
    <g fill="#fff" stroke="#fff" strokeWidth="5.5" strokeLinejoin="round">
      <Silhouette seat={seat} />
      <g transform="translate(0 3)"><Silhouette seat={seat} /></g>
    </g>
    <g transform="translate(0 3)" fill={seatDeep(seat)}><Silhouette seat={seat} /></g>
    <EmblemArt seat={seat} rim={false} />
  </svg>
));

// The flag outline differs per owner, so owners are not told apart by colour alone.
const FLAGS = [
  'M0-.44L.46-.27 0-.1Z', // fox: pennant
  'M0-.44H.46L.32-.27 .46-.1H0Z', // frog: swallowtail
  'M0-.44H.42V-.1H0Z', // bear: square
  'M0-.44H.24C.5-.44 .5-.1 .24-.1H0Z', // bunny: round
];

export interface Marker { key: string; owner: Seat; cell: number; real: boolean | null; kind?: TrapKind | null }

// Flag positions (foot of the pole) for 1 to 4 markers on a cell.
const SPOTS: [number, number, number][][] = [
  [[-0.2, 0.28, 1.25]],
  [[-0.42, 0.14, 0.95], [0.04, 0.32, 0.95]],
  [[-0.4, 0, 0.78], [0.06, 0, 0.78], [-0.16, 0.38, 0.78]],
  [[-0.42, 0, 0.76], [0.06, 0, 0.76], [-0.42, 0.4, 0.76], [0.06, 0.4, 0.76]],
];

const Flag = ({ owner }: { owner: Seat }) => (
  <g strokeLinejoin="round" strokeLinecap="round">
    <path d={`M0-.04V-.44${FLAGS[owner % 4]}`} fill="none" stroke="var(--surface)" strokeWidth=".2" />
    <path d={FLAGS[owner % 4]} fill={seatColour(owner)} stroke={`var(--tl-mark-${owner % 4})`} strokeWidth=".07" />
    <path d="M0 .04V-.46" stroke="var(--outline)" strokeWidth=".09" />
  </g>
);

function Pit({ real }: { real: boolean }) {
  return (
    <g strokeLinejoin="round">
      <ellipse cy=".3" rx=".42" ry=".17" fill={INK} stroke="var(--rim)" strokeWidth=".06" />
      {/* tooth mark: only ever drawn for the owner */}
      {real && <path d="M-.44 .2H.44L.3 .48 .15 .26 0 .5-.15 .26-.3 .48Z" fill={WHITE} stroke={INK} strokeWidth=".06" />}
    </g>
  );
}

/**
 * Covered pits with owner flags. Real and fake are drawn alike unless `real` is true.
 * `badges`: with trap types or teams, teeth on the pit do not say enough. Then the
 * real flag itself carries the icon of its trap.
 */
export const Markers = memo(({ markers, me, vanishing, badges }: { markers: Marker[]; me: Seat | null; vanishing: string; badges: boolean }) => {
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
              <Pit real={!badges && sorted.some((m) => m.real === true)} />
            </g>
            {sorted.map((m, i) => {
              const [x, y, s] = spots[Math.min(i, 3)];
              return (
                <g key={m.key} transform={`translate(${x} ${y}) scale(${s})`}>
                  <g className={gone.includes(m.key) ? 'tl-vanish' : 'tl-plant'}><Flag owner={m.owner} />
                    {badges && m.real === true && (
                      <g transform="translate(.02 .15) scale(.0225)" data-kind={m.kind ?? 'home'}>
                        <circle r="13.6" fill={WHITE} /><TrapIconArt kind={m.kind ?? 'home'} />
                      </g>
                    )}
                  </g>
                </g>
              );
            })}
            {/* flags of three or four owners hide the pit, so the tooth mark moves to the front */}
            {!badges && sorted.length > 2 && sorted.some((m) => m.real === true) && (
              <path d="M-.46 .34H.46L.31 .6 .155 .4 0 .62-.155 .4-.31 .6Z" fill={WHITE} stroke={INK} strokeWidth=".06" strokeLinejoin="round" />
            )}
          </g>
        );
      })}
    </>
  );
});
