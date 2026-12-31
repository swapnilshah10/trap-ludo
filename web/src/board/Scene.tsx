// Short effects above the board. CSS animations only: nothing here is needed
// for the game state, and removing the element at any time is safe.
import type { Seat } from '../net/protocol';
import { Emblem, seatColour, seatDeep } from './Emblem';
import { GRID, type Pt, cellPoint } from './geometry';
import type { Cue } from './plan';
import { SCENE, WORDS, trapCentre } from './trapPlace';

const INK = 'var(--ink)';
const pct = (v: number) => `${(v / GRID) * 100}%`;

/** A ring of round bits that fly outwards. */
const Bits = ({ colours, count = 12, r = 44 }: { colours: string[]; count?: number; r?: number }) => (
  <svg viewBox="-60 -60 120 120" className="tl-bits">
    {Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + 0.3;
      const far = r + (i % 3) * 5;
      return <circle key={i} cx={(Math.cos(a) * far).toFixed(1)} cy={(Math.sin(a) * far).toFixed(1)} r={2.6 + (i % 2) * 1.8} fill={colours[i % colours.length]} />;
    })}
  </svg>
);
const ALL = [0, 1, 2, 3].map(seatColour);

/** A soft puff, for captures and arrivals. */
const Puff = ({ at, size, colours }: { at: Pt; size: number; colours: string[] }) => (
  <div className="tl-fx tl-brief" style={{ left: pct(at.x), top: pct(at.y), width: pct(size), height: pct(size) }}>
    <svg viewBox="-60 -60 120 120" className="tl-pop"><circle r="32" fill="#fff" stroke={colours[0]} strokeWidth="8" /></svg>
    <Bits colours={colours} count={10} />
  </div>
);

// One jaw of the trap: the upper half of a steel ring with teeth pointing inwards.
// The other jaw is its mirror.
const JAW = (() => {
  const at = (deg: number, k: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(Math.cos(a) * 50 * k).toFixed(1)} ${(-Math.sin(a) * 50 * k).toFixed(1)}`;
  };
  // five separate teeth with gaps, so it reads as a mouth
  let d = 'M-50 0A50 50 0 0 1 50 0L43 0';
  for (let i = 0; i < 5; i++) d += `L${at(12 + i * 34, 0.86)}L${at(22 + i * 34, 0.6)}L${at(32 + i * 34, 0.86)}`;
  return `${d}L-43 0Z`;
})();
const Jaw = ({ down }: { down?: boolean }) => (
  <svg viewBox="-60 -60 120 120" className={`tl-jaw ${down ? 'tl-jaw-down' : 'tl-jaw-up'}`}>
    <g transform={down ? 'translate(0 9) scale(1 -1)' : 'translate(0 -9)'} strokeLinejoin="round" strokeWidth="2.5">
      <path d={JAW} fill="#93a4c4" stroke="#93a4c4" transform={`translate(0 ${down ? -4 : 4})`} />
      <path d={JAW} fill="#e6edf8" stroke="#e6edf8" />
    </g>
  </svg>
);

function TrapScene({ cue, me }: { cue: Extract<Cue, { kind: 'trap' }>; me: Seat | null }) {
  const at = trapCentre(cellPoint(cue.cell, me));
  const owners = cue.owners.slice(0, 3);
  return (
    <div className="tl-trap" data-phase={cue.phase}>
      <div className="tl-dim" />
      <div className="tl-fx" style={{ left: pct(at.x), top: pct(at.y), width: pct(SCENE), height: pct(SCENE) }}>
        <svg viewBox="-60 -60 120 120" className="tl-pit"><rect x="-49" y="-58" width="98" height="116" rx="49" fill={INK} /></svg>
        <Jaw />
        <Jaw down />
        <svg viewBox="-60 -60 120 120" className="tl-glow"><circle r="31" fill={`var(--tl-tint-${owners[0]})`} /></svg>
        <div className={`tl-laughers n${owners.length}`}>
          {owners.map((o) => <div key={o} className="tl-laugher"><Emblem seat={o} mood="laugh" size={100} /></div>)}
        </div>
        {WORDS.map((w) => (
          <span key={w.turn} className="tl-ha" style={{ left: `${50 + (w.x / SCENE) * 100}%`, top: `${50 + (w.y / SCENE) * 100}%`, rotate: `${w.turn}deg`, scale: w.size }}>Hee!</span>
        ))}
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
        <div className="tl-fx tl-phew" style={{ left: pct(Math.min(12.9, Math.max(2.1, p.x))), top: pct(p.y + (above ? -1.85 : 1.85)) }}>
          <span className="tl-pop">Phew!</span>
        </div>
      );
    }
    case 'capture':
      return <Puff at={cellPoint(cue.cell, me)} size={3.6} colours={[seatColour(cue.by), seatColour(cue.seat)]} />;
    case 'home':
      return <Puff at={{ x: 7.5, y: 7.5 }} size={5.4} colours={[seatColour(cue.seat), ...ALL]} />;
    case 'win':
      return (
        <div className="tl-trap">
          <div className="tl-dim" />
          <div className="tl-fx" style={{ left: '50%', top: '50%', width: pct(11), height: pct(11) }}>
            <svg viewBox="-60 -60 120 120" className="tl-pop"><circle r="40" fill={seatDeep(cue.seat)} cy="3" /><circle r="40" fill={seatColour(cue.seat)} /><circle r="34" fill={`var(--tl-tint-${cue.seat})`} /></svg>
            <Bits colours={ALL} count={20} r={48} />
            <div className="tl-winner"><Emblem seat={cue.seat} mood="laugh" size={100} /></div>
          </div>
        </div>
      );
    default:
      return null;
  }
}
