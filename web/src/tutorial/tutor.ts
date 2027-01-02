// The state machine of the lesson. Pure: timers and taps come in as actions.
import type { EventBatch } from '../board';
import { t } from '../i18n';
import type { Move } from '../net/protocol';
import { forcedMove } from '../ui/logic/turn';
import { type Game, type Outcome, plant, play, roll } from './referee';
import { type Line, STEPS, type Step, YOU } from './steps';

// roll, pick, place: the learner acts. watch: Milo is about to act.
// busy: the board is animating. done: the step is explained, Next goes on.
export type Stage = 'roll' | 'pick' | 'place' | 'watch' | 'busy' | 'done';

export interface Tutor {
  index: number;
  stage: Stage;
  game: Game;
  starts: Game[]; // start position of every step reached so far
  batch: EventBatch | null;
  seq: number;
  cell: number | null; // where the learner is about to hide the trap
  hint: string | null; // answer to a wrong tap
  hints: number; // counts wrong taps, so that the same hint can show again
}

export type Action =
  | { type: 'roll' }
  | { type: 'move'; move: Move }
  | { type: 'cell'; cell: number }
  | { type: 'plant' }
  | { type: 'rival' }
  | { type: 'batchDone'; seq: number }
  | { type: 'wrongTap' }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'replay' }
  | { type: 'restart' };

const FIRST: Record<Step['kind'], Stage> = { tell: 'done', play: 'roll', place: 'place', watch: 'watch' };

function enter(s: Pick<Tutor, 'starts' | 'seq' | 'hints'>, index: number, game: Game): Tutor {
  return {
    index, game, stage: FIRST[STEPS[index]!.kind], starts: [...s.starts.slice(0, index), game],
    batch: null, seq: s.seq, cell: null, hint: null, hints: s.hints,
  };
}

const NOWHERE = null as unknown as Game; // the first step ignores what came before

export const begin = (): Tutor => enter({ starts: [], seq: 0, hints: 0 }, 0, STEPS[0]!.start(NOWHERE));

/** What is kept over a reload: the start of every step reached. */
export interface Kept { index: number; starts: Game[] }

export function resume(kept?: Kept): Tutor {
  const start = kept && STEPS[kept.index] ? kept.starts[kept.index] : undefined;
  return start ? enter({ starts: kept!.starts, seq: 0, hints: 0 }, kept!.index, start) : begin();
}

export const stepNow = (s: Tutor): Step => STEPS[s.index]!;
export const isLast = (s: Tutor): boolean => s.index === STEPS.length - 1;
export const finished = (s: Tutor): boolean => isLast(s) && s.stage === 'done';

function run(s: Tutor, { events, game }: Outcome): Tutor {
  const seq = s.seq + 1;
  return { ...s, stage: 'busy', game, seq, batch: { seq, events, view: game.view }, hint: null };
}

const wrong = (s: Tutor, hint: string): Tutor => ({ ...s, hint, hints: s.hints + 1 });

export function reduce(s: Tutor, a: Action): Tutor {
  const step = stepNow(s);
  const view = s.game.view;
  switch (a.type) {
    case 'roll':
      return s.stage === 'roll' && step.kind === 'play' ? run(s, roll(s.game, step.die)) : s;
    case 'move': {
      if (s.stage !== 'pick' || step.kind !== 'play') return s;
      if (a.move.token !== step.token) return wrong(s, step.otherToken ?? t('Tap your other token.'));
      return run(s, play(s.game, a.move));
    }
    case 'cell':
      return s.stage === 'place' && view.layout.placeable.includes(a.cell) ? { ...s, cell: a.cell, hint: null } : s;
    case 'plant':
      return s.stage === 'place' && s.cell !== null ? run(s, plant(s.game, [{ seat: YOU, cell: s.cell }])) : s;
    case 'rival':
      if (s.stage !== 'watch' || step.kind !== 'watch') return s;
      return run(s, view.phase === 'rolling' ? roll(s.game, step.die(s.game)) : play(s.game, { token: 0 }));
    case 'batchDone': {
      if (s.batch?.seq !== a.seq) return s; // a step that was left early
      if (view.phase !== 'moving') return { ...s, batch: null, stage: 'done' };
      return { ...s, batch: null, stage: step.kind === 'watch' ? 'watch' : 'pick' };
    }
    case 'wrongTap': {
      const hint = wrongTapHint(s);
      return hint === null ? s : wrong(s, hint);
    }
    case 'next':
      return s.stage === 'done' && !isLast(s) ? enter(s, s.index + 1, STEPS[s.index + 1]!.start(s.game)) : s;
    case 'back':
      return s.index > 0 ? enter(s, s.index - 1, s.starts[s.index - 1]!) : s;
    case 'restart':
      return enter({ ...s, starts: [] }, 0, STEPS[0]!.start(NOWHERE));
    case 'replay':
      return enter(s, s.index, s.starts[s.index]!);
  }
}

/** A move with no choice, which the lesson plays as the game would. */
export const autoMoveOf = (s: Tutor) => (s.stage === 'pick' ? forcedMove(s.game.view) : null);

function wrongTapHint(s: Tutor): string | null {
  if (s.stage === 'roll') return t('Tap Roll first.');
  if (s.stage === 'place') return s.cell === null ? t('Traps go on cells with a plus.') : t('Tap Hide it when you are ready.');
  if (s.stage === 'pick' && !autoMoveOf(s)) return t('Tap your token, right above the arrow.');
  return null;
}

/** The words on screen: one title and at most two short sentences. */
export function lineOf(s: Tutor): Line {
  const step = stepNow(s);
  const line = ((): Line => {
    switch (step.kind) {
      case 'tell': return step.say;
      case 'watch': return s.stage === 'done' ? step.done : step.wait;
      case 'place': return s.stage !== 'place' ? step.done : s.cell === null ? step.pick : step.confirm;
      case 'play': {
        if (s.stage === 'done') return step.done;
        return s.stage === 'roll' || (s.stage === 'busy' && s.game.view.phase === 'moving') ? step.roll : step.pick;
      }
    }
  })();
  return s.hint === null ? line : { ...line, text: s.hint };
}

export type Point = 'next' | { token: number } | { cell: number };

/** What the learner should tap now. */
export function pointsOf(s: Tutor): Point[] {
  const step = stepNow(s);
  if (s.stage === 'done' || s.stage === 'roll') return ['next'];
  if (s.stage === 'place') return s.cell === null ? [] : ['next'];
  if (s.stage === 'pick' && step.kind === 'play' && !autoMoveOf(s)) return [{ token: step.token }];
  return [];
}

/** The cell the words are about, shown until something happens there. A trap is never marked. */
export function markOf(s: Tutor): number | null {
  const step = stepNow(s);
  return step.kind === 'play' && (s.stage === 'roll' || s.stage === 'pick') ? step.mark ?? null : null;
}

// Cells to suggest when somebody cannot decide where to hide: on Milo's way.
const SUGGESTED = 31;
export const suggestedCell = (s: Tutor): number | null => (s.stage === 'place' && s.cell === null ? SUGGESTED : null);
