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
const WAIT_MS = 1500; // longest shake while the server has not answered

/** A chunky white die. The picked one takes the player's colour. A one is the player's head. */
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
    <div className="tl-dice" role="group" aria-label={t('Dice')}>
      {[0, 1].map((i) => {
        const isTwin = twin && i === 1;
        const off = dice !== null && !usable[i] && !isTwin;
        const discarded = dice !== null && !isTwin && !off && selected !== null && selected !== i;
        const state = dice === null ? 'is-resting' : isTwin ? 'is-twin' : off ? 'is-off'
          : selected === i ? 'is-selected' : discarded ? 'is-discarded' : 'is-ready';
        const values = { die: i + 1, pips: dice?.[i] ?? 0 };
        const label = dice === null ? t('Die {die}, not rolled', values)
          : isTwin ? t('Die {die}: {pips}, same as die 1', values)
            : off ? t('Die {die}: {pips}, no move', values)
              : selected === i ? t('Die {die}: {pips}, selected', values)
                : discarded ? t('Die {die}: {pips}, will be discarded', values)
                  : t('Die {die}: {pips}', values);
        return (
          <button
            key={i} type="button" className={`tl-die ${state}${motion}`} aria-label={label}
            aria-pressed={selected === i} disabled={dice === null || !usable[i]}
            onClick={() => { playSound('tap'); onSelect(i); }}
          >
            <span className="tl-die-body"><Face pips={faces[i]} seat={seat} on={dice !== null && selected === i} /></span>
            {off && !flicker && <span className="tl-die-tag">{t('No move')}</span>}
            {isTwin && !flicker && <span className="tl-die-tag">{t('Same')}</span>}
          </button>
        );
      })}
      <button
        type="button" className="tl-roll" disabled={!canRoll || waiting}
        onClick={() => { playSound('roll'); setWaiting(true); onRoll(); }}
      >
        <span>{t('Roll')}</span>
      </button>
    </div>
  );
};
