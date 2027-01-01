// Everybody tricks somebody: Bear pushes Frog, Fox baits Frog with a fly, and
// Bunny has a second trap ready for Fox. A tap sets it all off.
import { useEffect, useRef, useState } from 'react';
import { EmblemArt, type Mood, toyColour } from '../../board/Emblem';
import { sound } from '../../board';
import { t } from '../../i18n';
import type { Seat } from '../../net/protocol';
import { box, circle, EDGE, Line, OUTLINE, PAPER, PIT, SLATE, Toy, WOOD_DEEP } from './ink';

// 0: any moment now. 1: Frog is caught. 2: so is Fox.
type Act = 0 | 1 | 2;
const SECOND_MS = 950;
const REST_MS = 3000;
const FIRST_MS = 1300; // it plays once by itself, so that people see what this game is

const GROUND = 206;

const Body = ({ seat, mood, size = 1, tilt = 0, tail }: { seat: Seat; mood: Mood; size?: number; tilt?: number; tail?: boolean }) => (
  <g transform={`scale(${size})`}>
    <g className="hero-lean" style={{ transform: `rotate(${tilt}deg)` }}>
      {tail && (
        <>
          <Line w={15} color={toyColour(0)} d="M12-8C34 1 44-5 54-8" />
          <Line w={12} color={PAPER} d="M53-8L60-10" />
        </>
      )}
      <Toy fill={toyColour(seat)} edge={4} d="M-20-6C-22-26-13-40 0-40S22-26 20-6Q19-1 13-1H-13Q-19-1-20-6Z" />
      <ellipse cy="-13" rx="11" ry="10" fill={PAPER} opacity=".55" />
      <g transform="translate(0 -56) scale(1.62)"><EmblemArt seat={seat} mood={mood} /></g>
    </g>
  </g>
);

const JAW = 'M-36 0C-37-24-23-42-2-45L-3-35C-10-33-15-30-18-26L-10-23L-22-19C-24-16-25-13-26-10L-16-8L-26-3L-26 0Z';

const Jaws = ({ x, size = 1, shut }: { x: number; size?: number; shut: boolean }) => (
  <g transform={`translate(${x} ${GROUND + 6}) scale(${size})`} className={shut ? 'jaws shut' : 'jaws'}>
    <g className="jaw-l"><Toy fill={SLATE} edge={2} d={JAW} /></g>
    <g transform="scale(-1 1)"><g className="jaw-r"><Toy fill={SLATE} edge={2} d={JAW} /></g></g>
    <Toy fill={SLATE} edge={3} d={box(-40, -3, 80, 9, 4.5)} />
  </g>
);

const Tile = ({ x, w }: { x: number; w: number }) => <Toy fill={PAPER} edge={7} d={box(x, GROUND, w, 28, 9)} />;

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
      <svg viewBox="0 58 440 186" aria-hidden="true">
        <Tile x={6} w={158} /><Tile x={246} w={82} /><Tile x={378} w={56} />
        <ellipse cx="205" cy={GROUND + 18} rx="40" ry="14" fill={PIT} />
        <ellipse cx="353" cy={GROUND + 18} rx="22" ry="10" fill={PIT} />

        <g transform={`translate(44 ${GROUND})`}><Body seat={2} size={1.1} mood={act ? 'laugh' : 'calm'} tilt={act ? 0 : 6} /></g>
        <g className="hero-push" style={{ transform: act ? 'translateX(-10px)' : 'none' }}>
          <Line w={12} color={toyColour(2)} d={`M66 ${GROUND - 32}L92 ${GROUND - 38}`} />
        </g>

        {/* Frog, on the edge or already in it. */}
        <g className="hero-frog" style={{ transform: act ? `translate(205px, ${GROUND + 4}px)` : `translate(132px, ${GROUND}px)` }}>
          <Body seat={1} mood={act === 1 ? 'sad' : act === 2 ? 'laugh' : 'calm'} size={1.2} tilt={act ? 0 : 9} />
        </g>
        <Jaws x={205} shut={act > 0} />

        {/* Fox with a fly on a rod, thrown away once Frog is caught. */}
        <g className="hero-fox" style={{ transform: act === 2 ? `translate(290px, ${GROUND - 5}px)` : `translate(290px, ${GROUND}px)` }}>
          <Body seat={0} size={1.2} mood={act === 0 ? 'calm' : act === 1 ? 'laugh' : 'sad'} tail />
          <g className="hero-rod" style={{ transform: act ? 'translateY(-46px) rotate(70deg)' : 'none', opacity: act ? 0 : 1 }}>
            <Line w={4} color={WOOD_DEEP} d="M-32-26L-72-134" />
            <g className="hero-fly">
              <Line w={1.6} color={SLATE} d="M-72-134V-106" />
              <path d={circle(-79, -106, 7, 4) + circle(-65, -106, 7, 4)} fill={PAPER} stroke={EDGE} strokeWidth="1.5" />
              <path d={circle(-72, -100, 5.5, 7)} fill={OUTLINE} />
            </g>
          </g>
          <Line w={12} color={toyColour(0)} d="M-20-31L-33-28" />
        </g>
        <Jaws x={353} size={0.56} shut={act === 2} />

        <g transform={`translate(408 ${GROUND})`}><Body seat={3} size={0.94} mood={act === 2 ? 'laugh' : 'calm'} tilt={act === 2 ? 0 : -5} /></g>
      </svg>
    </button>
  );
}

// The last letter is a trap, seen from above.
const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];
export const Wordmark = () => (
  <h1 className="wordmark">
    <span>
      Trap Lud<span className="sr-only">o</span>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="16.2" fill="none" stroke="currentColor" strokeWidth="6.6" />
        {TEETH.map((turn) => <path key={turn} transform={`translate(20 20) rotate(${turn})`} d="M-4-13.6H4L0-6Z" fill="currentColor" />)}
      </svg>
    </span>
  </h1>
);
