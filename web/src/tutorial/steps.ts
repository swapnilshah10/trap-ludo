// The script of the lesson: a position, the dice and the words for each step.
// What a move leads to is never written here; the referee works it out.
import type { Mood } from '../board/Emblem';
import type { GameView, Seat } from '../net/protocol';
import { type Game, HOME, LAYOUT, cellOf, newGame, tokensOf } from './referee';

export const YOU: Seat = 0;
export const RIVAL: Seat = 2;
export const NAMES: Record<Seat, string> = { [YOU]: 'You', [RIVAL]: 'Bunty' };

// Bunty's flags. The learner meets the one on cell 4, which is a fake.
export const RIVAL_FLAGS = { cells: [4, 19, 46], real: 19 } as const;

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
    say: { title: 'Get both tokens home first', text: 'Go once around, then up your red lane.' },
    button: 'Show me how',
  },
  {
    kind: 'play', name: 'Roll and climb', start: practice([0, -1], [0, -1]),
    dice: [2, 4], want: 0, token: 0, mark: 2,
    roll: { title: 'Tap Roll', text: 'You roll two dice, but use only one.' },
    pick: { title: 'Pick a die: tap the 2', text: 'It lands on the foot of a ladder.' },
    other: { title: 'Try the 2 instead', text: 'The 4 is only four steps. The 2 finds a ladder.' },
    move: () => ({ title: 'Now tap your token', text: 'The ring shows where it stops.' }),
    done: () => ({ title: 'Up you go!', text: 'The 4 is thrown away.', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Dodge the snake', start: practice([18, -1], [9, -1]),
    dice: [5, 3], want: 1, token: 0, mark: 23,
    roll: { title: 'Your turn. Tap Roll', text: 'Later on, a snake waits ahead.' },
    pick: { title: 'Dodge it: tap the 3', text: 'The 5 stops on the snake’s head.' },
    other: { title: 'Look where the ring is!', text: 'The 5 slides you down the snake. Tap the 3.', mood: 'sad' },
    move: () => ({ title: 'Now tap your token', text: '' }),
    done: () => ({ title: 'Snake dodged!', text: 'Only the head bites. Tap any snake to see where it goes.', mood: 'laugh' }),
  },
  {
    kind: 'place', name: 'Hide your trap', start: () => newGame([YOU, RIVAL]),
    pick: (left) => left === 3
      ? { title: 'Tap any 3 dotted cells', text: 'Every real game starts with 3 flags each.' }
      : { title: `${left} more ${left === 1 ? 'flag' : 'flags'} to plant`, text: 'Every real game starts with 3 flags each.' },
    arm: { title: 'Tap one flag to arm it', text: 'That is your real trap. The others are fakes.' },
    confirm: { title: 'The one with teeth is real', text: 'Happy with it? Then hide them.' },
    done: { title: 'All flags are up', text: 'Bunty has 3 too. Only the owner knows the real one.' },
  },
  {
    kind: 'watch', name: 'Your trap works', start: (before) => later(before, RIVAL, [0, -1], [ambushFrom(before.view), -1]),
    dice: (view) => {
      const pips = ((realCell(view) - 13 * RIVAL + 52) % 52) - tokensOf(view, RIVAL)[0];
      return [pips, pips === 3 ? 5 : 3];
    },
    wait: { title: 'Now watch Bunty', text: 'Bunty is close to your real trap…' },
    done: { title: 'Snap! You got Bunty', text: 'A real trap sends a token back to its yard.', mood: 'laugh' },
  },
  {
    kind: 'play', name: 'Bunty’s flags', start: (before) => later(before, YOU, [0, -1], [-1, -1]),
    dice: [4, 5], want: null, token: 0, mark: 4,
    roll: { title: 'Your turn. Tap Roll', text: 'Bunty’s flag is 4 steps ahead.' },
    pick: { title: 'You choose: 4 or 5?', text: 'The 4 stops on the flag. The 5 walks past.' },
    move: (die) => die === 0
      ? { title: 'Brave! Tap your token', text: 'It may be a fake. It may not.' }
      : { title: 'Careful! Tap your token', text: 'Walking past a flag is safe.' },
    done: (die) => die === 0
      ? { title: 'Phew, only a fake!', text: 'A real one sends you to the yard, with a bonus roll.', mood: 'laugh' }
      : { title: 'Safely past', text: 'A fake does nothing. A real one sends you to the yard, with a bonus roll.' },
  },
  {
    kind: 'play', name: 'Knock out a rival', start: (before) => later(before, YOU, [20, -1], [50, -1]),
    dice: [2, 4], want: 1, token: 0, mark: 24,
    roll: { title: 'Catch Bunty! Tap Roll', text: 'Bunty is 4 steps ahead, almost home.' },
    pick: { title: 'Tap the 4', text: 'It stops right on Bunty.' },
    other: { title: 'Try the 4 instead', text: 'The 2 stops short of Bunty.' },
    move: () => ({ title: 'Now tap your token', text: '' }),
    done: () => ({ title: 'Knock-out!', text: 'Back to the yard! Tokens on star and start cells are safe.', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Bonus rolls', start: (before) => before, card: true,
    dice: [6, 3], want: 0, token: 1,
    roll: { title: 'Bonus roll! Tap Roll', text: 'The knock-out earned it.' },
    pick: { title: 'Tap the 6', text: 'A 1 or a 6 opens the yard.' },
    other: { title: 'Try the 6 instead', text: 'Only a 1 or a 6 opens the yard.' },
    otherToken: 'That works too, but let us free the one in the yard.',
    move: () => ({ title: 'Tap the yard token', text: 'It comes out on your start cell.' }),
    done: () => ({ title: 'It is out! Now you roll again', text: '', mood: 'laugh' }),
  },
  {
    kind: 'play', name: 'Home!', start: (before) => later(before, YOU, [HOME, 53], [31, 9]),
    dice: [5, 3], want: 1, token: 1,
    roll: { title: 'Last one! Tap Roll', text: 'It needs exactly 3 to get home.' },
    pick: { title: 'Tap your token', text: 'The 5 is too many. Only the 3 works.' },
    move: () => ({ title: 'Tap your token', text: 'The 5 is too many. Only the 3 works.' }),
    done: () => ({ title: 'You win!', text: 'Both tokens are home.', mood: 'laugh' }),
  },
];
