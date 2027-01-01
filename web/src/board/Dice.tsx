import { type FC, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import '../styles/tokens.css';
import './colours.css';
import './board.css';
import type { DiceProps } from './contract';
import { Glyph, glyphFill, seatColour, seatDeep } from './Emblem';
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

/** A chunky white die. In play it takes the player's colour. A one is the player's head. */
function Face({ pips, seat, on }: { pips: number; seat: Seat; on: boolean }) {
  const mark = on ? glyphFill(seat) : seat === 2 ? 'var(--ink)' : seatDeep(seat);
  return (
    <svg viewBox="-30 -30 60 60" aria-hidden="true">
      <rect x="-27" y="-23" width="54" height="52" rx="14" fill={on ? seatDeep(seat) : 'var(--paper-edge)'} />
      <rect x="-27" y="-28" width="54" height="52" rx="14" fill={on ? seatColour(seat) : 'var(--paper)'} />
      <g transform="translate(0 -2)" fill={mark}>
        {pips === 1 ? <g transform="scale(1.35)"><Glyph seat={seat} fill={mark} /></g>
          : (PIPS[pips] ?? []).map(([x, y]) => <circle key={`${x}${y}`} cx={x * 13} cy={y * 13} r="5" />)}
      </g>
    </svg>
  );
}

const randomPips = () => 1 + Math.floor(Math.random() * 6);

export const Dice: FC<DiceProps> = ({ die, id, seat, canRoll, onRoll }) => {
  const [flicker, setFlicker] = useState<number | null>(null);
  const last = useRef(die ?? 6);
  const key = die === null ? '' : `${id}:${die}`;
  const before = useRef(key);

  // A fresh roll tumbles before it settles. A die already there on mount does not.
  useEffect(() => {
    const fresh = key !== '' && key !== before.current;
    before.current = key;
    if (die !== null) last.current = die;
    if (!fresh || prefersReducedMotion()) return;
    setFlicker(randomPips());
    const spin = setInterval(() => setFlicker(randomPips()), 75);
    const stop = setTimeout(() => { clearInterval(spin); setFlicker(null); }, TUMBLE_MS);
    return () => { clearInterval(spin); clearTimeout(stop); setFlicker(null); };
  }, [key]);

  const face = flicker ?? die ?? last.current;
  const state = die !== null ? 'is-rolled' : canRoll ? 'is-ready' : 'is-resting';

  return (
    <div className="tl-dice" role="group" aria-label={t('Die')}>
      <button
        type="button" className={`tl-die ${state}${flicker !== null ? ' is-tumbling' : ''}`}
        aria-label={die === null ? t('Die, not rolled') : t('Die: {pips}', { pips: die })}
        disabled={!canRoll}
        onClick={() => { playSound('tap'); onRoll(); }}
      >
        <span className="tl-die-body"><Face pips={face} seat={seat} on={die !== null || canRoll} /></span>
      </button>
    </div>
  );
};
