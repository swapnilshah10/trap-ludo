// Short effects above the board. CSS animations only: nothing here is needed
// for the game state, and removing the element at any time is safe.
import type { Seat } from '../net/protocol';
import { Emblem, seatColour } from './Emblem';
import { GRID, type Pt, cellPoint } from './geometry';
import type { Cue } from './plan';

const INK = 'var(--ink)';
const PAPER = 'var(--paper)';
const pct = (v: number) => `${(v / GRID) * 100}%`;

const rays = (n: number, inner: number, outer: number, jag = 0) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer - (jag && i % 4 === 0 ? jag : 0);
    const a = (i * Math.PI) / n - 0.2;
    return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }).join('') + 'Z';

const JAGGED = rays(13, 33, 48, 8);

function Burst({ at, size, fill, className = '', children }: { at: Pt; size: number; fill: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={`tl-fx ${className}`} style={{ left: pct(at.x), top: pct(at.y), width: pct(size), height: pct(size) }}>
      <svg viewBox="-50 -50 100 100" className="tl-pop">
        <path d={JAGGED} fill={INK} transform="translate(2 3)" />
        <path d={JAGGED} fill={fill} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        {children}
      </svg>
    </div>
  );
}

// One jaw of the pit: the upper half of a ring with teeth pointing inwards.
// The other jaw is its mirror.
const JAW = (() => {
  const at = (deg: number, k: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(Math.cos(a) * 50 * k).toFixed(1)} ${(-Math.sin(a) * 45 * k).toFixed(1)}`;
  };
  let d = 'M-50 0A50 45 0 0 1 50 0';
  for (let i = 0; i < 7; i++) {
    const from = (i * 180) / 7;
    d += `L${at(from, 0.86)}L${at(from + 90 / 7, i % 2 ? 0.56 : 0.64)}`;
  }
  return `${d}L${at(180, 0.86)}Z`;
})();

function TrapScene({ cue, me }: { cue: Extract<Cue, { kind: 'trap' }>; me: Seat | null }) {
  const cell = cellPoint(cue.cell, me);
  // keep the whole scene on the board
  const at = { x: Math.min(11.2, Math.max(3.8, cell.x)), y: Math.min(11.2, Math.max(4.2, cell.y)) };
  const owners = cue.owners.slice(0, 3);
  return (
    <div className="tl-trap" data-phase={cue.phase}>
      <div className="tl-dim" />
      <div className="tl-fx" style={{ left: pct(at.x), top: pct(at.y), width: pct(7.6), height: pct(7.6) }}>
        <svg viewBox="-60 -60 120 120" className="tl-rays"><path d={rays(18, 40, 62)} fill="var(--seat-2)" stroke={INK} strokeWidth="2" strokeLinejoin="round" /></svg>
        <svg viewBox="-60 -60 120 120" className="tl-pit">
          <ellipse rx="49" ry="44" fill={INK} />
        </svg>
        <svg viewBox="-60 -60 120 120" className="tl-glow"><path d={rays(12, 25, 34)} fill={seatColour(owners[0])} stroke={PAPER} strokeWidth="2" strokeLinejoin="round" /><circle r="24" fill={PAPER} /></svg>
        <svg viewBox="-60 -60 120 120" className="tl-jaw tl-jaw-up"><path d={JAW} fill={PAPER} stroke={INK} strokeWidth="3" strokeLinejoin="round" /></svg>
        <svg viewBox="-60 -60 120 120" className="tl-jaw tl-jaw-down"><path d={JAW} transform="scale(1 -1)" fill={PAPER} stroke={INK} strokeWidth="3" strokeLinejoin="round" /></svg>
        <div className={`tl-laughers n${owners.length}`}>
          {owners.map((o) => <div key={o} className="tl-laugher"><Emblem seat={o} mood="laugh" size={100} /></div>)}
        </div>
        <span className="tl-ha tl-ha1">Ha!</span>
        <span className="tl-ha tl-ha2">Ha!</span>
        <span className="tl-ha tl-ha3">Ha!</span>
      </div>
    </div>
  );
}

export function Scene({ cue, me }: { cue: Cue | null; me: Seat | null }) {
  if (!cue) return null;
  switch (cue.kind) {
    case 'trap':
      return <TrapScene cue={cue} me={me} />;
    case 'bluff': {
      if (cue.quick) return null;
      const p = cellPoint(cue.cell, me);
      const above = p.y > 2.4;
      return (
        <div className="tl-fx tl-phew" style={{ left: pct(Math.min(12.9, Math.max(2.1, p.x))), top: pct(p.y + (above ? -1.55 : 1.55)) }}>
          <span className="tl-pop">Phew!</span>
        </div>
      );
    }
    case 'capture':
      return <Burst at={cellPoint(cue.cell, me)} size={3.4} fill="var(--seat-2)" className="tl-brief" />;
    case 'home':
      return <Burst at={{ x: 7.5, y: 7.5 }} size={5} fill={PAPER} className="tl-brief tl-behind" />;
    case 'win':
      return (
        <div className="tl-trap">
          <div className="tl-dim" />
          <Burst at={{ x: 7.5, y: 7.5 }} size={13} fill={seatColour(cue.seat)} />
          <Burst at={{ x: 7.5, y: 7.5 }} size={8.6} fill={PAPER} />
          <div className="tl-fx" style={{ left: '50%', top: '50%', width: pct(5), height: pct(5) }}>
            <div className="tl-winner"><Emblem seat={cue.seat} mood="laugh" size={100} /></div>
          </div>
        </div>
      );
    default:
      return null;
  }
}
