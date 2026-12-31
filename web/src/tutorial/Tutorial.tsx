import { type FC, type MouseEvent, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Board, Dice, Emblem, sound } from '../board';
import { t } from '../i18n';
import { BackIcon } from '../ui/art/icons';
import { Button, IconButton } from '../ui/controls';
import { stepOf } from '../ui/logic/placement';
import { usableDice } from '../ui/logic/turn';
import { BoardGuide, cellTarget, tokenTarget } from './BoardGuide';
import { BonusCard } from './BonusCard';
import { tokensOf } from './referee';
import { markTutorialSeen } from './seen';
import { NAMES, RIVAL, STEPS, YOU } from './steps';
import './tutorial.css';
import { begin, finished, lineOf, markOf, pointsOf, reduce, stepNow, suggestedCell } from './tutor';

const FIT = [1, 0.95, 0.9, 0.85, 0.8];
const IDLE_MS = 6000; // no tap for this long: point harder
const WATCH_MS = { roll: 1900, move: 900 }; // time to read before Milo acts

const ReplayIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12A7.5 7.5 0 1 0 8 6M8.5 1.5L7.5 6.5L12.5 7.5" />
  </svg>
);

export interface TutorialProps {
  onFinish: () => void;
  onSkip: () => void;
  /** Words of the last card, for when onFinish leads somewhere else than a game against the Easy bot. */
  finish?: { text: string; button: string };
  /** Called once per step, when it is first reached. The first step is 1. */
  onStep?: (index: number) => void;
}

const FIRST_GAME = { text: t('Now try it for real, against an Easy bot.'), button: t('Play my first game') };

export const Tutorial: FC<TutorialProps> = ({ onFinish, onSkip, finish: finishWords = FIRST_GAME, onStep }) => {
  const [s, send] = useReducer(reduce, null, begin);
  const table = useRef<HTMLElement>(null);
  const step = stepNow(s);
  const line = lineOf(s);
  const points = pointsOf(s);
  const view = s.game.view;
  const { stage, index } = s;

  // The ref outlives StrictMode's second run of the effect, so no step is told twice.
  const furthest = useRef(0);
  useEffect(() => {
    if (index + 1 <= furthest.current) return;
    furthest.current = index + 1;
    onStep?.(index + 1);
  }, [index, onStep]);

  // Milo's turn plays by itself.
  useEffect(() => {
    if (stage !== 'watch') return;
    const timer = setTimeout(() => send({ type: 'rival' }), view.phase === 'rolling' ? WATCH_MS.roll : WATCH_MS.move);
    return () => clearTimeout(timer);
  }, [stage, view]);

  // A learner who does nothing gets a stronger hint. Any change starts the wait again.
  const moment = `${index}.${stage}.${s.seq}.${s.die}.${s.choice.cells.join()}.${s.choice.real}.${s.hints}`;
  const [idleAt, setIdleAt] = useState('');
  useEffect(() => {
    if (stage === 'busy' || stage === 'watch') return;
    const timer = setTimeout(() => setIdleAt(moment), IDLE_MS);
    return () => clearTimeout(timer);
  }, [stage, moment]);
  const strong = idleAt === moment;

  // Longer words of another language shrink a little until they fit their card.
  const words = useRef<HTMLDivElement>(null);
  const said = `${line.title}${line.text}`;
  useLayoutEffect(() => {
    const box = words.current;
    if (!box) return;
    const fit = () => {
      for (const size of FIT) {
        box.style.setProperty('--fit', String(size));
        if (box.scrollHeight <= box.parentElement!.clientHeight - 8) return;
      }
    };
    fit();
    window.addEventListener('resize', fit);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      window.removeEventListener('resize', fit);
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [said]);

  // Take the focus without a ring, so that a ring shows only to those who use keys.
  useEffect(() => table.current?.focus({ preventScroll: true }), []);

  // Keyboard and screen reader users land on the control to use next.
  const focusKey = `${index}.${stage}.${s.die}.${stage === 'place' ? stepOf(s.choice) : ''}`;
  useEffect(() => {
    const root = table.current;
    if (!root || (s.starts.length === 1 && s.seq === 0) || stage === 'busy' || stage === 'watch') return;
    const held = document.activeElement;
    if (stage === 'place' && held?.closest('.tl-board')) return; // still choosing cells
    const next = root.querySelector<HTMLElement>('[data-next]')
      ?? root.querySelector<HTMLElement>(tokenSelector(points))
      ?? root.querySelector<HTMLElement>(dockSelector(points));
    next?.focus({ preventScroll: true });
  }, [focusKey]);

  const finish = useCallback(() => { markTutorialSeen(); onFinish(); }, [onFinish]);
  const skip = useCallback(() => { markTutorialSeen(); onSkip(); }, [onSkip]);

  // Any tap that no control took gets a friendly answer.
  const taken = useRef(false);
  const onTableClick = (e: MouseEvent) => {
    if (taken.current) { taken.current = false; return; }
    if ((e.target as Element).closest('header, [data-next]')) return;
    send({ type: 'wrongTap' });
  };
  const take = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => { taken.current = true; fn(...args); };

  const rolled = s.batch?.events.some((e) => e.type === 'rolled') ?? false;
  const inHand = view.phase === 'moving' && (s.batch === null || rolled);
  const suggestion = strong ? suggestedCell(s) : null;
  const targets = [
    ...points.flatMap((p) => typeof p === 'string' ? [] : 'token' in p
      ? [tokenTarget(p.token, tokensOf(view, YOU)[p.token]!)] : [cellTarget(p.cell)]),
    ...(suggestion === null ? [] : [cellTarget(suggestion)]),
  ];
  const planting = step.kind === 'place' && stage === 'place';
  const armed = planting && stepOf(s.choice) === 'confirm';

  if (finished(s)) return <Finish words={finishWords} onFinish={finish} onBack={() => send({ type: 'replay' })} onAgain={() => send({ type: 'restart' })} />;

  return (
    <main className="table tut" ref={table} tabIndex={-1} data-strong={strong || undefined} onPointerDown={() => sound.unlock()} onClick={onTableClick}>
      <div className="tut-in">
        <header className="tut-bar">
          <IconButton label={t('Previous step')} disabled={index === 0} onClick={() => send({ type: 'back' })}><BackIcon /></IconButton>
          <IconButton label={t('Replay this step')} onClick={() => send({ type: 'replay' })}><ReplayIcon /></IconButton>
          <div className="tut-progress">
            <h1>{step.name}</h1>
            <div role="progressbar" aria-label={t('Lesson')} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-valuetext={t('Step {step} of {steps}', { step: index + 1, steps: STEPS.length })}>
              {STEPS.map((_, i) => <i key={i} className={i < index ? 'past' : i === index ? 'now' : ''} />)}
            </div>
          </div>
          <button type="button" className="link" onClick={skip}>{t('Skip')}</button>
        </header>

        <div className="tut-coach">
          <Emblem seat={YOU} size={56} mood={line.mood ?? 'calm'} />
          <div ref={words} role="status" aria-atomic="true" className={s.hint === null ? '' : 'tut-hint'}>
            <div key={`${line.title}${line.text}${s.hints}`}>
              <h2>{line.title}</h2>
              {line.text !== '' && <p>{line.text}</p>}
            </div>
          </div>
        </div>

        <div className="tut-board">
          <Board
            view={view}
            batch={s.batch}
            onBatchDone={(seq) => send({ type: 'batchDone', seq })}
            me={YOU}
            names={NAMES}
            moving={stage === 'pick' ? { die: s.die, onMove: take((move) => send({ type: 'move', move })) } : null}
            placing={planting ? { ...s.choice, seat: YOU, onTapCell: take((cell) => send({ type: 'cell', cell })) } : null}
          />
          <BoardGuide route={step.kind === 'tell'} mark={markOf(s)} targets={targets} />
          {step.kind === 'play' && step.card && stage === 'done' && <BonusCard />}
        </div>

        <div className="tut-dock" inert={step.kind === 'watch' && stage !== 'done'} data-point={points.filter((p) => typeof p === 'string').join(' ')}>
          {stage === 'done' ? (
            <Button data-next fill="gold" className="big" onClick={take(() => send({ type: 'next' }))}>
              {step.kind === 'tell' ? step.button : t('Next')}
            </Button>
          ) : planting ? (
            <Button data-next={armed || undefined} fill="gold" className="big" disabled={!armed} onClick={take(() => send({ type: 'plant' }))}>
              {t('Hide them')}
            </Button>
          ) : step.kind !== 'place' && (
            <Dice
              dice={inHand ? view.dice : null}
              seat={step.kind === 'watch' ? RIVAL : YOU}
              canRoll={stage === 'roll'}
              onRoll={take(() => send({ type: 'roll' }))}
              usable={inHand && step.kind === 'play' ? usableDice(view.legal) : [step.kind === 'watch', step.kind === 'watch']}
              selected={step.kind === 'watch' ? (stage === 'watch' ? 0 : null) : s.die}
              onSelect={take((die) => send({ type: 'die', die }))}
            />
          )}
        </div>
      </div>
    </main>
  );
};

const tokenSelector = (points: ReturnType<typeof pointsOf>) => {
  const token = points.find((p) => typeof p === 'object' && 'token' in p) as { token: number } | undefined;
  return token ? `.tl-board [data-key="${token.token}"]` : ':not(*)';
};
const dockSelector = (points: ReturnType<typeof pointsOf>) => {
  const nth = { die0: 1, die1: 2, roll: 3 } as Record<string, number>;
  const first = points.find((p) => typeof p === 'string' && p in nth) as string | undefined;
  return first ? `.tut-dock [role=group] > button:nth-of-type(${nth[first]})` : ':not(*)';
};

const SCRAPS = Array.from({ length: 16 }, (_, i) => i);

interface FinishProps { words: { text: string; button: string }; onFinish: () => void; onAgain: () => void; onBack: () => void }

function Finish({ words, onFinish, onAgain, onBack }: FinishProps) {
  return (
    <main className="table tut" onPointerDown={() => sound.unlock()}>
      <div className="cover tut-finish">
        <div className="tut-scraps" aria-hidden="true">{SCRAPS.map((i) => <i key={i} />)}</div>
        <div className="label">
          <Emblem seat={YOU} size={132} mood="laugh" />
          <h1>{t('You know the game!')}</h1>
          <p role="status">{words.text}</p>
          <Button fill="gold" className="wide big" autoFocus onClick={onFinish}>{words.button}</Button>
          <div className="tut-again">
            <button type="button" className="link" onClick={onBack}>{t('Back')}</button>
            <button type="button" className="link" onClick={onAgain}>{t('Repeat the lesson')}</button>
          </div>
        </div>
      </div>
    </main>
  );
}
