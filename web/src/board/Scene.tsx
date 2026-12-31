// Short effects above the board. CSS animations only: nothing here is needed
// for the game state, and removing the element at any time is safe.
import type { CSSProperties, ReactNode } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { Emblem, EmblemArt, Mask, toyColour, seatDeep } from './Emblem';
import { GRID, type Pt, cellPoint, platePoint } from './geometry';
import type { Cue } from './plan';
import { SCENE, WORDS, trapCentre } from './trapPlace';

const INK = 'var(--ink)';
// Bright in both themes, because a scene is a lit stage in front of a dark board.
const TINT = ['#fee3df', '#d3f1e4', '#fff0cd', '#dbe8fe'];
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
const ALL = [0, 1, 2, 3].map(toyColour);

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

const ICE = '#cdeafb';
const ICE_DEEP = '#8cc9ee';
const box = '-60 -60 120 120';

/** Shouts around a scene, at the given places of WORDS. Long translations get smaller type. */
const Shouts = ({ text, places }: { text: string; places: number[] }) => (
  <>
    {places.map((i) => {
      const w = WORDS[i];
      return (
        <span
          key={i} className="tl-ha"
          style={{
            left: `${50 + (w.x / SCENE) * 100}%`, top: `${50 + (w.y / SCENE) * 100}%`, rotate: `${w.turn}deg`, scale: w.size,
            fontSize: `${(11.5 * Math.min(1, 4 / [...text].length)).toFixed(2)}cqi`,
          }}
        >{text}</span>
      );
    })}
  </>
);

/** A head inside a scene: middle and size in the -60..60 box. */
const Head = ({ x = 0, y = 0, size, className, children }: { x?: number; y?: number; size: number; className: string; children: ReactNode }) => (
  <svg viewBox={box} className={className}>
    <g transform={`translate(${x} ${y}) scale(${size / 48})`}>{children}</g>
  </svg>
);

/** Steel jaws and the giggling owner: the token goes back to its yard. */
const HomeTrap = ({ owners }: { owners: Seat[] }) => (
  <>
    <svg viewBox={box} className="tl-pit"><rect x="-49" y="-58" width="98" height="116" rx="49" fill={INK} /></svg>
    <Jaw />
    <Jaw down />
    <svg viewBox={box} className="tl-glow"><circle r="31" fill={TINT[owners[0]]} /></svg>
    <div className={`tl-laughers n${owners.length}`}>
      {owners.map((o) => <div key={o} className="tl-laugher"><Emblem seat={o} mood="laugh" size={100} /></div>)}
    </div>
    <Shouts text={t('Hee!')} places={[0, 1, 2]} />
  </>
);

/** The victim in a block of ice, the owner peeping over it. */
const FreezeTrap = ({ seat, owners }: { seat: Seat; owners: Seat[] }) => (
  <>
    {owners.map((o, i) => (
      <Head key={o} x={14 - i * 26} y={-33} size={46} className="tl-peep"><EmblemArt seat={o} mood="laugh" /></Head>
    ))}
    <svg viewBox={box} className="tl-ice">
      <rect x="-37" y="-17" width="74" height="75" rx="13" fill={ICE_DEEP} />
      <rect x="-37" y="-21" width="74" height="73" rx="13" fill={ICE} />
      <g transform="translate(0 17) scale(1.2)" className="tl-shiver"><EmblemArt seat={seat} mood="sad" /></g>
      <rect x="-37" y="-21" width="74" height="73" rx="13" fill={ICE} opacity=".42" />
      <path d="M-28 6V-8Q-28-13-23-13H-12M27 28V40Q27 44 23 44H17" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      {/* snow that slides off the top */}
      <path d="M-42-20C-42-30-32-32-28-28-22-34-10-33-6-28 2-34 14-33 18-27 26-33 42-30 42-19 42-10 33-11 31-15 28-2 20-4 19-14 14-9 6-10 3-15 1-5-9-6-11-15-16-9-25-9-28-15-31-9-42-10-42-20Z" fill="#fff" />
    </svg>
    <Shouts text={t('Brrr!')} places={[0]} />
  </>
);

/** Two holes in the board: each head comes out of the other one's hole. */
const SwapTrap = ({ seat, owner }: { seat: Seat; owner: Seat }) => {
  const hole = (x: number, y: number, s: Seat) => (
    <g transform={`translate(${x} ${y})`}><circle r="28" cy="2.5" fill={seatDeep(s)} /><circle r="28" fill={toyColour(s)} /><circle r="22.5" fill={INK} /></g>
  );
  return (
    <>
      <svg viewBox={box} className="tl-pit">
        {hole(-27, 14, seat)}{hole(27, 14, owner)}
        <g fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-20-22C-10-37 10-37 19-25M20.5-37V-23.5H7" />
          <path d="M20 50C10 60 -10 60 -19 51M-20.5 61V49.5H-8" />
        </g>
      </svg>
      <Head x={27} y={12} size={46} className="tl-cross tl-cross-a"><EmblemArt seat={seat} mood="sad" /></Head>
      <Head x={-27} y={12} size={46} className="tl-cross tl-cross-b"><EmblemArt seat={owner} mood="laugh" /></Head>
      <Shouts text={t('Swap!')} places={[1]} />
    </>
  );
};

const DIE = [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]];
const DieArt = ({ x, y, turn, pips }: { x: number; y: number; turn: number; pips: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <rect x="-13" y="-9" width="26" height="25" rx="7" fill="#c6d2e6" />
    <rect x="-13" y="-13" width="26" height="25" rx="7" fill="#fff" />
    {DIE.slice(0, pips).map(([a, b]) => <circle key={`${a}${b}`} cx={a * 6} cy={b * 6 - 0.5} r="2.7" fill={INK} />)}
  </g>
);

/** The owner as a burglar in the light of a torch, with both dice. */
const StealTrap = ({ owner }: { owner: Seat }) => (
  <>
    <svg viewBox={box} className="tl-pit"><circle r="50" fill={TINT[owner]} /></svg>
    <Head x={-2} y={-3} size={76} className="tl-thief"><EmblemArt seat={owner} mood="laugh" /><Mask seat={owner} /></Head>
    <svg viewBox={box} className="tl-grab"><DieArt x={-33} y={34} turn={-16} pips={5} /><DieArt x={33} y={30} turn={14} pips={3} /></svg>
    <Shouts text={t('Mine!')} places={[0, 1]} />
  </>
);

function TrapScene({ cue, me }: { cue: Extract<Cue, { kind: 'trap' }>; me: Seat | null }) {
  const at = trapCentre(cellPoint(cue.cell, me));
  const owners = cue.owners.slice(0, 3);
  return (
    <div className="tl-trap" data-phase={cue.phase} data-type={cue.type}>
      <div className="tl-dim" />
      <div className="tl-fx" style={{ left: pct(at.x), top: pct(at.y), width: pct(SCENE), height: pct(SCENE) }}>
        {cue.type === 'home' && <HomeTrap owners={owners} />}
        {cue.type === 'freeze' && <FreezeTrap seat={cue.seat} owners={owners.slice(0, 2)} />}
        {cue.type === 'swap' && <SwapTrap seat={cue.seat} owner={owners[0]} />}
        {cue.type === 'steal' && <StealTrap owner={owners[0]} />}
      </div>
    </div>
  );
}

/** Stays on the yard card of a player who misses the next turn. */
export function FrozenSign({ seat, me, name }: { seat: Seat; me: Seat | null; name: string }) {
  const p = platePoint(seat, me);
  const inwards = p.x < GRID / 2 ? 1 : -1;
  return (
    <span
      className="tl-fx tl-frozen" role="img" aria-label={t('{name} is frozen and misses a turn', { name })}
      style={{ left: pct(p.x + 1.72 * inwards), top: pct(p.y + 1.6), width: pct(1.4), height: pct(1.4) }}
    >
      <svg viewBox="-12 -12 24 24" className="tl-pop" aria-hidden="true">
        <circle r="12" fill="#fff" /><circle r="10.2" fill={ICE_DEEP} /><circle r="10.2" cy="-.9" fill={ICE} opacity=".75" />
        <g fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          {[0, 60, 120, 180, 240, 300].map((a) => <path key={a} transform={`rotate(${a})`} d="M0 0V-7M-2.2-6.3L0-4.3 2.2-6.3" />)}
        </g>
      </svg>
    </span>
  );
}

/** Both dice fly from the card of the victim to the card of the thief. */
function Loot({ from, to }: { from: Pt; to: Pt }) {
  const cqi = 100 / (GRID * 1.056);
  const away = { '--dx': `${((from.x - to.x) * cqi).toFixed(1)}cqi`, '--dy': `${((from.y - to.y) * cqi).toFixed(1)}cqi` } as CSSProperties;
  return (
    <div className="tl-fx tl-loot" style={{ left: pct(to.x), top: pct(to.y), width: pct(3.2), height: pct(3.2) }}>
      <svg viewBox="-30 -30 60 60" className="tl-loot-die" style={away}><DieArt x={-14} y={2} turn={-14} pips={5} /></svg>
      <svg viewBox="-30 -30 60 60" className="tl-loot-die is-late" style={away}><DieArt x={14} y={-2} turn={12} pips={3} /></svg>
    </div>
  );
}

const Say = ({ at, children }: { at: Pt; children: ReactNode }) => (
  <div className="tl-fx tl-phew" style={{ left: pct(Math.min(12.9, Math.max(2.1, at.x))), top: pct(at.y) }}>
    <span className="tl-pop">{children}</span>
  </div>
);

export function Scene({ cue, me }: { cue: Cue | null; me: Seat | null }) {
  if (!cue) return null;
  switch (cue.kind) {
    case 'trap':
      return <TrapScene cue={cue} me={me} />;
    case 'bluff': {
      if (cue.quick) return null;
      const p = cellPoint(cue.cell, me);
      return <Say at={{ x: p.x, y: p.y + (p.y > 2.4 ? -1.85 : 1.85) }}>{t('Phew!')}</Say>;
    }
    case 'skip': {
      const p = platePoint(cue.seat, me);
      return <Say at={{ x: p.x, y: p.y + 0.3 }}>{t('Brrr!')}</Say>;
    }
    case 'loot':
      return <Loot from={platePoint(cue.seat, me)} to={platePoint(cue.by, me)} />;
    case 'time':
      return (
        <div className="tl-fx tl-clock" style={{ left: '50%', top: '50%', width: pct(4), height: pct(4) }}>
          <svg viewBox={box} className="tl-pop">
            <g stroke={INK} strokeWidth="9" strokeLinecap="round"><path d="M-30-38L-40-28M30-38L40-28" /></g>
            <circle r="42" cy="4" fill={INK} stroke="var(--rim)" strokeWidth="3" /><circle r="33" cy="4" fill="#fff" />
            <path d="M0-14V5L13 13" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      );
    case 'capture':
      return <Puff at={cellPoint(cue.cell, me)} size={3.6} colours={[toyColour(cue.by), toyColour(cue.seat)]} />;
    case 'home':
      return <Puff at={{ x: 7.5, y: 7.5 }} size={5.4} colours={[toyColour(cue.seat), ...ALL]} />;
    case 'win': {
      const [a, b] = cue.seats;
      const half = (r: number, fill: string) => <path d={`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Z`} fill={fill} />;
      return (
        <div className="tl-trap">
          <div className="tl-dim" />
          <div className="tl-fx" style={{ left: '50%', top: '50%', width: pct(11), height: pct(11) }}>
            <svg viewBox="-60 -60 120 120" className="tl-pop">
              <circle r="40" fill={seatDeep(a)} cy="3" />
              {b !== undefined && <g transform="translate(0 3)">{half(40, seatDeep(b))}</g>}
              <circle r="40" fill={toyColour(a)} />
              {b !== undefined && half(40, toyColour(b))}
              <circle r="34" fill={TINT[a]} />
              {b !== undefined && half(34, TINT[b])}
            </svg>
            <Bits colours={ALL} count={20} r={48} />
            {b === undefined
              ? <div className="tl-winner"><Emblem seat={a} mood="laugh" size={100} /></div>
              : [a, b].map((s) => <div key={s} className="tl-winner is-pair"><Emblem seat={s} mood="laugh" size={100} /></div>)}
          </div>
        </div>
      );
    }
    default:
      return null;
  }
}
