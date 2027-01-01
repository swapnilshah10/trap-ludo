// Four pieces on a path that looks harmless. Two hidden traps go off, one after
// the other. A tap sets it all off again.
import { useEffect, useRef, useState } from 'react';
import { PieceArt, type Mood } from '../../board/Emblem';
import { sound } from '../../board';
import { t } from '../../i18n';
import type { Seat } from '../../net/protocol';
import { PIT } from './ink';
import { JAW_SRC } from '../../board/renders';

// 0: any moment now. 1: Frog is caught. 2: so is Fox.
type Act = 0 | 1 | 2;
const SECOND_MS = 950;
const REST_MS = 3000;
const FIRST_MS = 1300; // it plays once by itself, so that people see what this game is

const GROUND = 206;

const Piece = ({ seat, mood, size = 1 }: { seat: Seat; mood: Mood; size?: number }) => (
  <g transform={`scale(${size})`}><ellipse cx="2" cy="-1" rx="21" ry="3" fill="var(--shade)" /><PieceArt seat={seat} mood={mood} /></g>
);

// The trap snaps up around the foot of whoever stands on it.
const Jaws = ({ x }: { x: number }) => (
  <g transform={`translate(${x} ${GROUND + 12})`}>
    <g className="hero-jaw"><image href={JAW_SRC} x="-41" y="-41" width="82" height="44" /></g>
  </g>
);

const Tile = ({ x, w }: { x: number; w: number }) => (
  <>
    <rect x={x + 2} y={GROUND + 8} width={w} height="24" rx="5" fill="var(--shade)" opacity=".45" />
    <rect x={x} y={GROUND - 6} width={w} height="34" rx="4" fill="#b3aa99" />
    <rect x={x} y={GROUND - 6} width={w} height="12" rx="4" fill="#f3eee2" />
    <rect x={x} y={GROUND + 4} width={w} height="22" rx="3" fill="url(#hero-tile)" />
  </>
);

export function Hero() {
  const [act, setAct] = useState<Act>(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const play = () => {
    timers.current.forEach(clearTimeout);
    setAct(1);
    timers.current = [setTimeout(() => setAct(2), SECOND_MS), setTimeout(() => setAct(0), REST_MS)];
  };
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timers.current = [setTimeout(play, FIRST_MS)];
    return () => timers.current.forEach(clearTimeout);
  }, []);

  return (
    <button type="button" className="hero" aria-label={t('Spring the trap')} onClick={() => { sound.tap(); play(); }}>
      <svg viewBox="0 76 440 166" aria-hidden="true">
        <linearGradient id="hero-tile" x2="0" y2="1"><stop stopColor="#e4ddce" /><stop offset="1" stopColor="#c9c0ae" /></linearGradient>
        <Tile x={6} w={82} /><Tile x={92} w={82} /><Tile x={264} w={82} /><Tile x={352} w={82} />
        {act === 0 ? <Tile x={178} w={82} /> : <ellipse cx="219" cy={GROUND + 14} rx="40" ry="12" fill={PIT} />}

        <g transform={`translate(47 ${GROUND})`}><Piece seat={2} size={1.36} mood={act ? 'laugh' : 'calm'} /></g>
        {/* Frog steps on a cell that looked like any other. */}
        <g className="hero-step" style={{ transform: act ? `translate(219px, ${GROUND + 6}px)` : `translate(133px, ${GROUND}px)` }}>
          <Piece seat={1} size={1.36} mood={act ? 'sad' : 'calm'} />
        </g>
        {act > 0 && <Jaws x={219} />}
        <g transform={`translate(305 ${GROUND})`}><Piece seat={0} size={1.36} mood={act === 1 ? 'laugh' : act === 2 ? 'sad' : 'calm'} /></g>
        {act === 2 && <Jaws x={305} />}
        <g transform={`translate(393 ${GROUND})`}><Piece seat={3} size={1.36} mood={act === 2 ? 'laugh' : 'calm'} /></g>
      </svg>
    </button>
  );
}

// The last letter is a trap, seen from above.
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];
export const Wordmark = () => (
  <h1 className="wordmark" aria-label="Trap Ludo">
    <span aria-hidden="true">
      Trap Lud
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="16.2" fill="none" stroke="currentColor" strokeWidth="6.6" />
        {TEETH.map((turn) => <path key={turn} transform={`translate(20 20) rotate(${turn})`} d="M-4-13.6H4L0-6Z" fill="currentColor" />)}
      </svg>
    </span>
  </h1>
);
