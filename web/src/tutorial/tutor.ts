// The state machine of the lesson. Pure: timers and taps come in as actions.
import type { EventBatch } from '../board';
import { t } from '../i18n';
import type { Move } from '../net/protocol';
import { type Choice, MARKERS, NO_CHOICE, stepOf, tapCell } from '../ui/logic/placement';
import { onlyDie } from '../ui/logic/turn';
import { type Game, type Outcome, plant, play, roll } from './referee';
import { type Line, STEPS, type Step, YOU, realCell } from './steps';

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
  die: number | null;
  choice: Choice;
  hint: string | null; // answer to a wrong tap
  hints: number; // counts wrong taps, so that the same hint can show again
}

export type Action =
  | { type: 'roll' }
  | { type: 'die'; die: number }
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
    batch: null, seq: s.seq, die: null, choice: NO_CHOICE, hint: null, hints: s.hints,
  };
}

const NOWHERE = null as unknown as Game; // the first step ignores what came before

export const begin = (): Tutor => enter({ starts: [], seq: 0, hints: 0 }, 0, STEPS[0]!.start(NOWHERE));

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
      return s.stage === 'roll' && step.kind === 'play' ? run(s, roll(s.game, step.dice)) : s;
    case 'die':
      return s.stage === 'pick' && view.legal.some((m) => m.die === a.die) ? { ...s, die: a.die, hint: null } : s;
    case 'move': {
      if (s.stage !== 'pick' || step.kind !== 'play') return s;
      if (step.want !== null && a.move.die !== step.want) return wrong(s, t('Not with this die. Tap the {pips} first.', { pips: step.dice[step.want]! }));
      if (a.move.token !== step.token) return wrong(s, step.otherToken ?? t('Tap your other token.'));
      return run(s, play(s.game, a.move));
    }
    case 'cell': {
      if (s.stage !== 'place') return s;
      const choice = tapCell(s.choice, a.cell, view.layout.placeable);
      return choice === s.choice ? wrong(s, t('Three flags are enough. Tap one of them.')) : { ...s, choice, hint: null };
    }
    case 'plant': {
      const { cells, real } = s.choice;
      if (s.stage !== 'place' || real === null || cells.length !== MARKERS) return s;
      return run(s, plant(s.game, [{ seat: YOU, cells, real }], YOU));
    }
    case 'rival':
      if (s.stage !== 'watch' || step.kind !== 'watch') return s;
      return run(s, view.phase === 'rolling' ? roll(s.game, step.dice(view)) : play(s.game, { token: 0, die: 0 }));
    case 'batchDone': {
      if (s.batch?.seq !== a.seq) return s; // a step that was left early
      if (view.phase !== 'moving') return { ...s, batch: null, stage: 'done' };
      return { ...s, batch: null, stage: step.kind === 'watch' ? 'watch' : 'pick', die: onlyDie(view.legal) };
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

/** True when the learner has the right die in hand and only the token is left. */
export function tokenNext(s: Tutor): boolean {
  const step = stepNow(s);
  return s.stage === 'pick' && step.kind === 'play' && s.die !== null && (step.want === null || s.die === step.want);
}

function wrongTapHint(s: Tutor): string | null {
  const step = stepNow(s);
  if (s.stage === 'roll') return t('Look around if you like, then tap Roll.');
  if (s.stage === 'place') {
    const at = stepOf(s.choice);
    return at === 'pick' ? t('Flags go on cells with a plus.') : at === 'arm' ? t('Tap one of your three flags.') : t('Tap Hide them when you are ready.');
  }
  if (s.stage === 'pick' && step.kind === 'play') {
    if (tokenNext(s)) return t('Tap your token, right above the arrow.');
    return step.want === null ? t('First tap a die: the {a} or the {b}.', { a: step.dice[0], b: step.dice[1] }) : t('First tap the {pips} below.', { pips: step.dice[step.want]! });
  }
  return null;
}

/** The words on screen: one title and at most two short sentences. */
export function lineOf(s: Tutor): Line {
  const step = stepNow(s);
  const line = ((): Line => {
    switch (step.kind) {
      case 'tell': return step.say;
      case 'watch': return s.stage === 'done' ? step.done : step.wait;
      case 'place': {
        if (s.stage !== 'place') return step.done;
        const at = stepOf(s.choice);
        return at === 'pick' ? step.pick(MARKERS - s.choice.cells.length) : at === 'arm' ? step.arm : step.confirm;
      }
      case 'play': {
        if (s.stage === 'done') return step.done(s.die ?? 0);
        const rolled = s.game.view.phase === 'moving' && s.stage !== 'busy';
        if (s.stage === 'roll' || (s.stage === 'busy' && s.game.view.phase === 'moving')) return step.roll;
        if (rolled && !tokenNext(s)) return s.die === null ? step.pick : step.other ?? step.pick;
        return step.move(s.die ?? 0);
      }
    }
  })();
  return s.hint === null ? line : { ...line, text: s.hint };
}

export type Point = 'roll' | 'die0' | 'die1' | 'next' | { token: number } | { cell: number };

/** What the learner should tap now. */
export function pointsOf(s: Tutor): Point[] {
  const step = stepNow(s);
  if (s.stage === 'done') return ['next'];
  if (s.stage === 'roll') return ['roll'];
  if (s.stage === 'place') {
    const at = stepOf(s.choice);
    if (at === 'pick') return [];
    return at === 'arm' ? s.choice.cells.map((cell) => ({ cell })) : ['next'];
  }
  if (s.stage === 'pick' && step.kind === 'play') {
    if (tokenNext(s)) return [{ token: step.token }];
    return step.want === null ? ['die0', 'die1'] : [step.want === 0 ? 'die0' : 'die1'];
  }
  return [];
}

/** The cell the words are about, shown until something happens there. */
export function markOf(s: Tutor): number | null {
  const step = stepNow(s);
  if (step.kind === 'watch') return s.stage === 'watch' ? realCell(s.game.view) : null;
  return step.kind === 'play' && (s.stage === 'roll' || s.stage === 'pick') && !tokenNext(s) ? step.mark ?? null : null;
}

// Cells to suggest when somebody cannot decide where to plant: on Milo's way.
const SUGGESTED = [31, 35, 44];
export const suggestedCell = (s: Tutor): number | null =>
  s.stage === 'place' && stepOf(s.choice) === 'pick' ? SUGGESTED.find((c) => !s.choice.cells.includes(c)) ?? null : null;
