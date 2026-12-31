import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { GameView } from '../net/protocol';
import type { EventBatch } from './contract';
import { type Cue, type Shown, planBatch, shownOf, startOf } from './plan';
import { type Run, runSteps } from './runner';

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// One entry per batch, shared by all mounted boards. It keeps onBatchDone to a
// single call when a board is unmounted, remounted or doubled by StrictMode.
interface Entry { owner: object | null; done: boolean }
const ledger = new WeakMap<GameView, Map<number, Entry>>();
function entryFor(batch: EventBatch): Entry {
  let bySeq = ledger.get(batch.view);
  if (!bySeq) ledger.set(batch.view, (bySeq = new Map()));
  let entry = bySeq.get(batch.seq);
  if (!entry) bySeq.set(batch.seq, (entry = { owner: null, done: false }));
  return entry;
}

interface Display { key: GameView | null; shown: Shown; cue: Cue | null; done: boolean }

export function useBatch(
  view: GameView,
  batch: EventBatch | null,
  onBatchDone: (seq: number) => void,
  animate: (cue: Cue, ms: number, reduced: boolean) => void,
) {
  const idle = useMemo(() => shownOf(view), [view]);
  const [display, setDisplay] = useState<Display>(() => ({ key: null, shown: idle, cue: null, done: true }));
  const last = useRef<Shown | null>(null);
  const run = useRef<Run | null>(null);
  const onDone = useRef(onBatchDone);
  const play = useRef(animate);

  const mine = batch !== null && display.key === batch.view;
  let shown = idle;
  if (batch) shown = mine ? display.shown : startOf(last.current ?? idle, batch.events);
  const cue = mine ? display.cue : null;
  const busy = batch !== null && !(mine && display.done);

  useLayoutEffect(() => {
    onDone.current = onBatchDone;
    play.current = animate;
    last.current = shown;
  });

  useEffect(() => {
    if (!batch) return;
    const entry = entryFor(batch);
    const end = shownOf(batch.view);
    if (entry.done) {
      setDisplay({ key: batch.view, shown: end, cue: null, done: true });
      return;
    }
    const owner = {};
    entry.owner = owner;
    let live = true;
    const complete = () => {
      if (entry.done) return;
      entry.done = true;
      onDone.current(batch.seq);
    };
    const onHidden = () => { if (document.hidden) run.current?.finish(); };

    // Start after React has finished this commit: steps use flushSync.
    queueMicrotask(() => {
      if (!live) return;
      const reduced = prefersReducedMotion();
      const from = last.current ?? end;
      const steps = document.hidden ? [] : planBatch(batch.events, from, batch.view, reduced);
      runSteps({
        steps,
        end,
        commit: (next, nextCue, ms) => {
          flushSync(() => setDisplay({ key: batch.view, shown: next, cue: nextCue, done: nextCue === null }));
          if (nextCue) play.current(nextCue, ms, reduced);
        },
        onFinish: complete,
        onStart: (r) => { run.current = r; },
      });
    });
    document.addEventListener('visibilitychange', onHidden);

    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onHidden);
      if (run.current) {
        run.current.abandon();
        run.current = null;
        last.current = end; // the next batch starts from where this one would have ended
      }
      // A StrictMode or keyed remount claims the batch before this runs.
      queueMicrotask(() => { if (entry.owner === owner) complete(); });
    };
  }, [batch?.view, batch?.seq]);

  const skipScene = useCallback(() => run.current?.skipScene() ?? false, []);
  return { shown, cue, busy, skipScene };
}
