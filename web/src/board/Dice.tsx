import { type FC, useEffect, useRef, useState } from 'react';
import type { Seat } from '../net/protocol';
import '../styles/tokens.css';
import './board.css';
import type { DiceProps } from './contract';
import { Glyph, seatColour } from './Emblem';
import { playSound } from './sound';
import { prefersReducedMotion } from './useBatch';

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
const TUMBLE_MS = 480;
const WAIT_MS = 1500; // longest shake while the server has not answered

function Face({ pips, seat }: { pips: number; seat: Seat }) {
  return (
    <svg viewBox="-30 -30 60 60" aria-hidden="true">
      <rect x="-23.5" y="-21.5" width="49" height="49" rx="8" fill="var(--ink)" />
      <rect className="tl-die-face" x="-26" y="-26" width="49" height="49" rx="8" stroke="var(--ink)" strokeWidth="3.2" />
      <rect x="-21.6" y="-21.6" width="40.2" height="40.2" rx="4.5" fill="none" stroke={seatColour(seat)} strokeWidth="1.2" />
      <g transform="translate(-1.5 -1.5)">
        {pips === 1 ? (
          <>
            <g transform="translate(1 1) scale(1.35)"><Glyph seat={seat} fill={seatColour(seat)} /></g>
            <g transform="scale(1.35)" className="tl-die-line"><Glyph seat={seat} fill="none" /></g>
          </>
        ) : (PIPS[pips] ?? []).map(([x, y]) => (
          <g key={`${x}${y}`} transform={`translate(${x * 11.6} ${y * 11.6})`}>
            <circle cx=".6" cy=".6" r="4.6" fill={seatColour(seat)} />
            <circle r="4.6" fill="none" stroke="var(--ink)" strokeWidth="1.9" />
          </g>
        ))}
      </g>
    </svg>
  );
}

const randomPair = (): [number, number] => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];

export const Dice: FC<DiceProps> = ({ dice, seat, canRoll, onRoll, usable, selected, onSelect }) => {
  const [flicker, setFlicker] = useState<[number, number] | null>(null);
  const [waiting, setWaiting] = useState(false);
  const last = useRef<[number, number]>([1, 6]);
  const key = dice ? dice.join() : '';
  const before = useRef(key);

  // Fresh dice tumble before they settle. Dice already there on mount do not.
  useEffect(() => {
    const fresh = key !== '' && key !== before.current;
    before.current = key;
    if (key !== '') {
      last.current = key.split(',').map(Number) as [number, number];
      setWaiting(false);
    }
    if (!fresh || prefersReducedMotion()) return;
    setFlicker(randomPair());
    const spin = setInterval(() => setFlicker(randomPair()), 75);
    const stop = setTimeout(() => { clearInterval(spin); setFlicker(null); }, TUMBLE_MS);
    return () => { clearInterval(spin); clearTimeout(stop); setFlicker(null); };
  }, [key]);

  // Shake at once after a tap on Roll, until the dice arrive.
  useEffect(() => {
    if (!waiting) return;
    const stop = setTimeout(() => setWaiting(false), WAIT_MS);
    return () => clearTimeout(stop);
  }, [waiting]);
  useEffect(() => { if (!canRoll) return; setWaiting(false); }, [canRoll]);

  const faces = flicker ?? dice ?? last.current;
  const twin = dice !== null && dice[0] === dice[1] && usable[0] && !usable[1];
  const motion = flicker ? ' is-tumbling' : waiting ? ' is-shaking' : '';

  return (
    <div className="tl-dice" role="group" aria-label="Dice">
      {[0, 1].map((i) => {
        const isTwin = twin && i === 1;
        const off = dice !== null && !usable[i] && !isTwin;
        const discarded = dice !== null && !isTwin && !off && selected !== null && selected !== i;
        const state = dice === null ? 'is-resting' : isTwin ? 'is-twin' : off ? 'is-off'
          : selected === i ? 'is-selected' : discarded ? 'is-discarded' : 'is-ready';
        const label = dice === null ? `Die ${i + 1}, not rolled`
          : `Die ${i + 1}: ${dice[i]}${isTwin ? ', same as die 1' : off ? ', no move' : selected === i ? ', selected' : discarded ? ', will be discarded' : ''}`;
        return (
          <button
            key={i} type="button" className={`tl-die ${state}${motion}`} aria-label={label}
            aria-pressed={selected === i} disabled={dice === null || !usable[i]}
            onClick={() => { playSound('tap'); onSelect(i); }}
          >
            <span className="tl-die-body"><Face pips={faces[i]} seat={seat} /></span>
            {off && !flicker && <span className="tl-die-tag">No move</span>}
            {isTwin && !flicker && <span className="tl-die-tag">Same</span>}
          </button>
        );
      })}
      <button
        type="button" className="tl-roll" disabled={!canRoll || waiting}
        style={{ '--roller': seatColour(seat) } as React.CSSProperties}
        onClick={() => { playSound('roll'); setWaiting(true); onRoll(); }}
      >
        <span>Roll</span>
      </button>
    </div>
  );
};
