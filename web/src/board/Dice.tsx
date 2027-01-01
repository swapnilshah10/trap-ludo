import { type FC, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import '../styles/tokens.css';
import './colours.css';
import './board.css';
import type { DiceProps } from './contract';
import { DieFace } from './DieFace';
import { warmUp } from './renders';
import { playSound } from './sound';
import { prefersReducedMotion } from './useBatch';

const TUMBLE_MS = 480;

/** An ivory die. In play it takes the player's colour. */
const Face = ({ pips, seat, on }: { pips: number; seat: Seat; on: boolean }) => (
  <svg viewBox="-26 -26 52 52" aria-hidden="true">
    <ellipse cx="2" cy="23" rx="24" ry="5" fill="var(--tl-drop)" />
    <DieFace seat={on ? seat : null} pips={pips} />
  </svg>
);

const randomPips = () => 1 + Math.floor(Math.random() * 6);

export const Dice: FC<DiceProps> = ({ die, id, seat, canRoll, onRoll }) => {
  const [flicker, setFlicker] = useState<number | null>(null);
  const last = useRef(die ?? 6);
  const key = die === null ? '' : `${id}:${die}`;
  const before = useRef(key);

  useEffect(warmUp, []);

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
