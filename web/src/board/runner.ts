// Plays planned steps on timers. It never waits for an animation to report
// back, and a watchdog ends it if a timer goes missing.
import type { Cue, Shown, Step } from './plan';

export interface RunOptions {
  steps: readonly Step[];
  end: Shown;
  commit: (shown: Shown, cue: Cue | null, ms: number) => void;
  onFinish: () => void; // called exactly once, after the last commit
  onStart?: (run: Run) => void; // called before the first step
}

export interface Run {
  skipScene(): boolean; // true when a scene was playing
  finish(): void; // jump to the end now
  abandon(): void; // stop without another commit or onFinish
}

export const WATCHDOG_SLACK_MS = 1500;

export function runSteps({ steps, end, commit, onFinish, onStart }: RunOptions): Run {
  let i = -1;
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    over = true;
    clearTimeout(timer);
    clearTimeout(watchdog);
  };
  const finish = () => {
    if (over) return;
    stop();
    try {
      commit(end, null, 0);
    } catch (err) {
      console.error('board: final commit failed', err);
    }
    onFinish();
  };
  const next = () => {
    if (over) return;
    i++;
    const step = steps[i];
    if (!step) return finish();
    try {
      commit(step.shown, step.cue, step.ms);
    } catch (err) {
      console.error('board: animation step failed', err);
      return finish();
    }
    // The commit may have ended the run, for example through an unmount.
    if (!over) timer = setTimeout(next, step.ms);
  };

  const total = steps.reduce((sum, s) => sum + s.ms, 0);
  watchdog = setTimeout(finish, total + WATCHDOG_SLACK_MS);

  const run: Run = {
    finish,
    abandon: stop,
    skipScene() {
      const scene = steps[i]?.scene ?? null;
      if (over || scene === null) return false;
      clearTimeout(timer);
      while (steps[i + 1] && steps[i + 1].scene === scene) i++;
      next();
      return true;
    },
  };
  onStart?.(run);
  next();
  return run;
}
