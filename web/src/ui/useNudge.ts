import { useEffect, useState } from 'react';
import type { GameView } from '../net/protocol';

export const NUDGE_AFTER = 10_000;
export const NUDGE_MS = 1000;

/** True for a second when somebody has not acted for ten. Once per step. */
export function useNudge(view: GameView, waiting: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    let timer = setTimeout(() => {
      setOn(true);
      timer = setTimeout(() => setOn(false), NUDGE_MS);
    }, NUDGE_AFTER);
    return () => { clearTimeout(timer); setOn(false); };
  }, [view, waiting]);
  return on;
}
