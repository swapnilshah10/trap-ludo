// Short effects above the board. CSS animations only: nothing here is needed
// for the game state, and removing the element at any time is safe.
import type { CSSProperties, ReactNode } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { Emblem, EmblemArt, Mask, toyColour, seatDeep } from './Emblem';
import { DieFace } from './DieFace';
import { GRID, type Pt, cellPoint, platePoint } from './geometry';
import type { Cue } from './plan';
import { JAW_SRC } from './renders';
import { SCENE, WORD, trapCentre } from './trapPlace';

const INK = 'var(--ink)';
// Bright in both themes, because a scene is a lit stage in front of a dark board.
const TINT = ['#f2ddd8', '#d6e8e0', '#f5e8cc', '#d9e3f0'];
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

/** One half of a steel trap. The other one is its mirror. */
const Jaw = ({ down }: { down?: boolean }) => (
  <svg viewBox="-60 -60 120 120" className={`tl-jaw ${down ? 'tl-jaw-down' : 'tl-jaw-up'}`}>
    <g transform={down ? 'translate(0 9) scale(1 -1)' : 'translate(0 -9)'}><image href={JAW_SRC} x="-52" y="-52" width="104" height="56" /></g>
  </svg>
);

const ICE = '#cdeafb';
const ICE_DEEP = '#8cc9ee';
const box = '-60 -60 120 120';

/** What happens, in one word above the scene. Long translations get smaller type. */
const Shouts = ({ text }: { text: string }) => (
  <span className="tl-ha" style={{ left: '50%', top: `${50 + (WORD.y / SCENE) * 100}%`, fontSize: `${(9 * Math.min(1, 9 / [...text].length)).toFixed(2)}cqi` }}>{text}</span>
);

/** A head inside a scene: middle and size in the -60..60 box. */
const Head = ({ x = 0, y = 0, size, className, children }: { x?: number; y?: number; size: number; className: string; children: ReactNode }) => (
  <svg viewBox={box} className={className}>
    <g transform={`translate(${x} ${y}) scale(${size / 48})`}>{children}</g>
  </svg>
);

/** Steel jaws and the amused owner: the token goes back to its yard. */
const HomeTrap = ({ owners }: { owners: Seat[] }) => (
  <>
    <svg viewBox={box} className="tl-pit"><rect x="-49" y="-58" width="98" height="116" rx="49" fill={INK} /></svg>
    <Jaw />
    <Jaw down />
    <svg viewBox={box} className="tl-glow"><circle r="31" fill={TINT[owners[0]]} /></svg>
    <div className={`tl-laughers n${owners.length}`}>
      {owners.map((o) => <div key={o} className="tl-laugher"><Emblem seat={o} mood="laugh" size={100} /></div>)}
    </div>
    <Shouts text={t('Trapped!')} />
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
    <Shouts text={t('Frozen!')} />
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
      <Shouts text={t('Swap!')} />
    </>
  );
};

const DieArt = ({ x, y, turn, pips }: { x: number; y: number; turn: number; pips: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn}) scale(.56)`}><DieFace seat={null} pips={pips} /></g>
);

/** The owner as a burglar in the light of a torch, with the die. */
const StealTrap = ({ owner }: { owner: Seat }) => (
  <>
    <svg viewBox={box} className="tl-pit"><circle r="50" fill={TINT[owner]} /></svg>
    <Head x={-2} y={-3} size={76} className="tl-thief"><EmblemArt seat={owner} mood="laugh" /><Mask seat={owner} /></Head>
    <svg viewBox={box} className="tl-grab"><DieArt x={33} y={30} turn={14} pips={5} /></svg>
    <Shouts text={t('Mine!')} />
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

/** The die flies from the card of the victim to the card of the thief. */
function Loot({ from, to }: { from: Pt; to: Pt }) {
  const cqi = 100 / (GRID * 1.056);
  const away = { '--dx': `${((from.x - to.x) * cqi).toFixed(1)}cqi`, '--dy': `${((from.y - to.y) * cqi).toFixed(1)}cqi` } as CSSProperties;
  return (
    <div className="tl-fx tl-loot" style={{ left: pct(to.x), top: pct(to.y), width: pct(3.2), height: pct(3.2) }}>
      <svg viewBox="-30 -30 60 60" className="tl-loot-die" style={away}><DieArt x={0} y={0} turn={-14} pips={5} /></svg>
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
    case 'skip': {
      const p = platePoint(cue.seat, me);
      return <Say at={{ x: p.x, y: p.y + 0.3 }}>{t('Misses a turn')}</Say>;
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
