// The script of the lesson: a position, the dice and the words for each step.
// What a move leads to is never written here; the referee works it out.
import type { Mood } from '../board/Emblem';
import type { GameView, Seat } from '../net/protocol';
import { type Game, HOME, LAYOUT, cellOf, newGame, plant, tokensOf } from './referee';

export const YOU: Seat = 0;
export const RIVAL: Seat = 2;
export const NAMES: Record<Seat, string> = { [YOU]: 'You', [RIVAL]: 'Bunty' };

// Bunty's flags. The learner meets the one on cell 7, which is a fake.
export const RIVAL_FLAGS = { cells: [7, 22, 44], real: 44 } as const;

export interface Line { title: string; text: string; mood?: Mood } // text may be empty

interface Base {
  name: string;
  /** The position at the start of the step, given how the step before it ended. */
  start: (before: Game) => Game;
}
export interface TellStep extends Base { kind: 'tell'; say: Line; button: string }
export interface PlayStep extends Base {
  kind: 'play';
  dice: [number, number];
  want: number | null; // the die to pick, or null when both are fine
  token: number;
  roll: Line;
  pick: Line;
  other?: Line; // after a tap on the die that is not wanted
  otherToken?: string; // after a tap on a token that is not wanted
  move: (die: number) => Line;
  done: (die: number) => Line;
  card?: boolean;
  mark?: number; // the cell this step is about, ringed until the move is made
}
export interface PlaceStep extends Base { kind: 'place'; pick: (left: number) => Line; arm: Line; confirm: Line; done: Line }
export interface WatchStep extends Base { kind: 'watch'; dice: (view: GameView) => [number, number]; wait: Line; done: Line }
export type Step = TellStep | PlayStep | PlaceStep | WatchStep;

// Each step shows only the flags it needs. A side without flags is a normal
// sight: all three go when the real one springs.
const noFlags = (game: Game): Game => ({ traps: [], view: { ...game.view, markers: [] } });

/** Only Bunty's flags stand: yours went when Bunty fell into your trap. */
function rivalFlags(): Game {
  const yours = { seat: YOU, cells: [5, 9, 11], real: 5 };
  const { game } = plant(newGame([YOU, RIVAL]), [yours, { seat: RIVAL, ...RIVAL_FLAGS }], YOU);
  return { ...game, view: { ...game.view, markers: game.view.markers.filter((m) => m.owner === RIVAL) } };
}

/** A fresh turn for `turn`, with tokens as given and the flags left as they were. */
function later(game: Game, turn: Seat, you: [number, number], rival: [number, number]): Game {
  return {
    ...game,
    view: {
      ...game.view, phase: 'rolling', turn, dice: null, legal: [], rolls_used: 0, ranking: [],
      seats: [{ seat: YOU, placed: true, tokens: you }, { seat: RIVAL, placed: true, tokens: rival }],
    },
  };
}

const practice = (you: [number, number], rival: [number, number]) => (): Game => {
  const game = newGame([YOU, RIVAL]);
  return later(game, YOU, you, rival);
};

const NO_REST = new Set([...LAYOUT.ladders, ...LAYOUT.snakes].map(([foot]) => foot));

export const realCell = (view: GameView) => view.markers.find((m) => m.owner === YOU && m.real)!.cell;

/** Where Bunty waits so that one die leads straight into the learner's real trap. */
export function ambushFrom(view: GameView): number {
  const trap = (realCell(view) - 13 * RIVAL + 52) % 52;
  const yours = view.markers.filter((m) => m.owner === YOU).map((m) => m.cell);
  const ways = [4, 3, 5, 2, 6, 1].map((pips) => trap - pips).filter((p) => {
    const cell = cellOf(RIVAL, p);
    return cell !== null && !NO_REST.has(cell) && !yours.includes(cell);
  });
  // Your start cell is safe to share, but two tokens there look crowded.
  const from = ways.find((p) => cellOf(RIVAL, p) !== 0) ?? ways[0];
  if (from === undefined) throw new Error('no way into the trap');
  return from;
}

export const STEPS: Step[] = [
  {
    kind: 'tell', name: 'The goal', start: practice([0, -1], [0, -1]),
    say: { title: 'Get both tokens home first', text: 'Once around, then up your red lane.' },
    button: 'Start',
  },
  {
    kind: 'play', name: 'Roll and climb', start: practice([0, -1], [0, -1]),
    dice: [2, 4], want: 0, token: 0, mark: 2,
    roll: { title: 'Tap Roll', text: 'Two dice, but you use only one.' },
    pick: { title: 'Tap the 2', text: 'It reaches a ladder.' },
    other: { title: 'Try the 2 instead', text: 'It reaches a ladder.' },
    move: () => ({ title: 'Now tap your token', text: '' }),
    done: () => ({ title: 'Up you go!', text: 'The 4 is thrown away.', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Dodge the snake', start: practice([9, -1], [4, -1]),
    dice: [3, 5], want: 1, token: 0, mark: 12,
    roll: { title: 'Tap Roll', text: 'A snake waits ahead.' },
    pick: { title: 'Tap the 5', text: 'The 3 stops on the snake’s head.' },
    other: { title: 'See where the 3 goes?', text: 'Down the snake! Tap the 5.', mood: 'sad' },
    move: () => ({ title: 'Now tap your token', text: '' }),
    done: () => ({ title: 'Snake dodged!', text: 'Only its head bites.', mood: 'laugh' }),
  },
  {
    kind: 'place', name: 'Hide your trap', start: () => newGame([YOU, RIVAL]),
    pick: (left) => left === 3
      ? { title: 'Tap 3 dotted cells', text: 'Every game starts with your 3 flags.' }
      : { title: `${left} more`, text: '' },
    arm: { title: 'Tap one to make it real', text: 'The other two are fakes.' },
    confirm: { title: 'The one with teeth is real', text: '' },
    done: { title: 'Trap hidden!', text: 'Bunty cannot tell which flag is real.' },
  },
  {
    kind: 'watch', name: 'Your trap works', start: (before) => later(before, RIVAL, [0, -1], [ambushFrom(before.view), -1]),
    dice: (view) => {
      const pips = ((realCell(view) - 13 * RIVAL + 52) % 52) - tokensOf(view, RIVAL)[0];
      return [pips, pips === 3 ? 5 : 3];
    },
    wait: { title: 'Watch Bunty…', text: 'So close to your real trap!' },
    done: { title: 'Snap!', text: 'Your trap sent Bunty back to the yard.', mood: 'laugh' },
  },
  {
    kind: 'play', name: 'Bunty’s flags', start: () => later(rivalFlags(), YOU, [3, -1], [-1, -1]),
    dice: [4, 5], want: null, token: 0, mark: 7,
    roll: { title: 'Tap Roll', text: 'Bunty hid 3 flags too.' },
    pick: { title: 'You choose: 4 or 5?', text: 'The 4 stops on a flag. The 5 walks past.' },
    move: (die) => ({ title: die === 0 ? 'Brave! Tap your token' : 'Careful! Tap your token', text: '' }),
    done: (die) => die === 0
      ? { title: 'Phew, a fake!', text: 'A real one sends you to the yard.', mood: 'laugh' }
      : { title: 'Safely past', text: 'A real one sends you to the yard.' },
  },
  {
    kind: 'play', name: 'Knock out a rival', start: (before) => later(noFlags(before), YOU, [20, -1], [50, -1]),
    dice: [2, 4], want: 1, token: 0, mark: 24,
    roll: { title: 'Catch Bunty! Tap Roll', text: '' },
    pick: { title: 'Tap the 4', text: 'It stops right on Bunty.' },
    other: { title: 'Try the 4 instead', text: 'The 2 stops short.' },
    move: () => ({ title: 'Now tap your token', text: '' }),
    done: () => ({ title: 'Knock-out!', text: 'Tokens on star and start cells are safe.', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Bonus rolls', start: (before) => before, card: true,
    dice: [6, 3], want: 0, token: 1,
    roll: { title: 'Bonus roll! Tap Roll', text: '' },
    pick: { title: 'Tap the 6', text: 'A 1 or a 6 opens the yard.' },
    other: { title: 'Try the 6 instead', text: 'Only a 1 or a 6 opens the yard.' },
    otherToken: 'Tap the one in the yard.',
    move: () => ({ title: 'Tap the yard token', text: '' }),
    done: () => ({ title: 'Out! Now you roll again', text: '', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Home!', start: (before) => later(before, YOU, [HOME, 53], [31, -1]),
    dice: [5, 3], want: 1, token: 1,
    roll: { title: 'Tap Roll', text: 'You need exactly 3.' },
    pick: { title: 'Tap your token', text: 'The 5 is too many.' },
    move: () => ({ title: 'Tap your token', text: 'The 5 is too many.' }),
    done: () => ({ title: 'You win!', text: '', mood: 'laugh' }),
  },
];
