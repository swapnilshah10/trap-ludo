// The script of the lesson: a position, the dice and the words for each step.
// What a move leads to is never written here; the referee works it out.
import type { Mood } from '../board/Emblem';
import { t } from '../i18n';
import type { GameView, Seat } from '../net/protocol';
import { type Game, HOME, LAYOUT, cellOf, newGame, plant, tokensOf } from './referee';

export const YOU: Seat = 0;
export const RIVAL: Seat = 2;
export const NAMES: Record<Seat, string> = { [YOU]: t('You'), [RIVAL]: t('Milo') };

// Milo's flags. The learner meets the one on cell 7, which is a fake.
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

/** Only Milo's flags stand: yours went when Milo fell into your trap. */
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
      ...game.view, phase: 'rolling', turn, dice: null, legal: [], rolls_used: 0, ranking: [], winners: [],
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

/** Where Milo waits so that one die leads straight into the learner's real trap. */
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
    kind: 'tell', name: t('The goal'), start: practice([0, -1], [0, -1]),
    say: { title: t('Get both tokens home first'), text: t('Once around, then up your red lane.') },
    button: t('Start'),
  },
  {
    kind: 'play', name: t('Roll and climb'), start: practice([0, -1], [0, -1]),
    dice: [2, 4], want: 0, token: 0, mark: 2,
    roll: { title: t('Tap Roll'), text: t('Two dice, but you use only one.') },
    pick: { title: t('Tap the {pips}', { pips: 2 }), text: t('It reaches a ladder.') },
    other: { title: t('Try the {pips} instead', { pips: 2 }), text: t('It reaches a ladder.') },
    move: () => ({ title: t('Now tap your token'), text: '' }),
    done: () => ({ title: t('Up you go!'), text: t('The 4 is thrown away.'), mood: 'laugh' }),
  },
  {
    kind: 'play', name: t('Dodge the snake'), start: practice([9, -1], [4, -1]),
    dice: [3, 5], want: 1, token: 0, mark: 12,
    roll: { title: t('Tap Roll'), text: t('A snake waits ahead.') },
    pick: { title: t('Tap the {pips}', { pips: 5 }), text: t('The 3 stops on the snake’s head.') },
    other: { title: t('See where the 3 goes?'), text: t('Down the snake! Tap the 5.'), mood: 'sad' },
    move: () => ({ title: t('Now tap your token'), text: '' }),
    done: () => ({ title: t('Snake dodged!'), text: t('Only its head bites.'), mood: 'laugh' }),
  },
  {
    kind: 'place', name: t('Hide your trap'), start: () => newGame([YOU, RIVAL]),
    pick: (left) => left === 3
      ? { title: t('Plant 3 flags'), text: t('Tap any 3 cells with a plus.') }
      : { title: left === 1 ? t('1 more') : t('{count} more', { count: left }), text: '' },
    arm: { title: t('Tap one to make it real'), text: t('The other two are fakes.') },
    confirm: { title: t('The one with teeth is real'), text: '' },
    done: { title: t('Trap hidden!'), text: t('Milo cannot tell which flag is real.') },
  },
  {
    kind: 'watch', name: t('Your trap works'), start: (before) => later(before, RIVAL, [0, -1], [ambushFrom(before.view), -1]),
    dice: (view) => {
      const pips = ((realCell(view) - 13 * RIVAL + 52) % 52) - tokensOf(view, RIVAL)[0];
      return [pips, pips === 3 ? 5 : 3];
    },
    wait: { title: t('Watch Milo…'), text: t('So close to your real trap!') },
    done: { title: t('Snap!'), text: t('Your trap sent Milo back to the yard.'), mood: 'laugh' },
  },
  {
    kind: 'play', name: t('Milo’s flags'), start: () => later(rivalFlags(), YOU, [3, -1], [-1, -1]),
    dice: [4, 5], want: null, token: 0, mark: 7,
    roll: { title: t('Tap Roll'), text: t('Milo hid 3 flags too.') },
    pick: { title: t('You choose: 4 or 5?'), text: t('The 4 stops on a flag. The 5 walks past.') },
    move: (die) => ({ title: die === 0 ? t('Brave! Tap your token') : t('Careful! Tap your token'), text: '' }),
    done: (die) => die === 0
      ? { title: t('Phew, a fake!'), text: t('A real one sends you to the yard.'), mood: 'laugh' }
      : { title: t('Safely past'), text: t('A real one sends you to the yard.') },
  },
  {
    kind: 'play', name: t('Knock out a rival'), start: (before) => later(noFlags(before), YOU, [20, -1], [50, -1]),
    dice: [2, 4], want: 1, token: 0, mark: 24,
    roll: { title: t('Catch Milo! Tap Roll'), text: '' },
    pick: { title: t('Tap the {pips}', { pips: 4 }), text: t('It stops right on Milo.') },
    other: { title: t('Try the {pips} instead', { pips: 4 }), text: t('The 2 stops short.') },
    move: () => ({ title: t('Now tap your token'), text: '' }),
    done: () => ({ title: t('Knock-out!'), text: t('Tokens on star and start cells are safe.'), mood: 'laugh' }),
  },
  {
    kind: 'play', name: t('Bonus rolls'), start: (before) => before, card: true,
    dice: [6, 3], want: 0, token: 1,
    roll: { title: t('Bonus roll! Tap Roll'), text: '' },
    pick: { title: t('Tap the {pips}', { pips: 6 }), text: t('A 1 or a 6 opens the yard.') },
    other: { title: t('Try the {pips} instead', { pips: 6 }), text: t('Only a 1 or a 6 opens the yard.') },
    otherToken: t('Tap the one in the yard.'),
    move: () => ({ title: t('Tap the yard token'), text: '' }),
    done: () => ({ title: t('Out! Now you roll again'), text: '', mood: 'laugh' }),
  },
  {
    kind: 'play', name: t('Home!'), start: (before) => later(before, YOU, [HOME, 53], [31, -1]),
    dice: [5, 3], want: 1, token: 1,
    roll: { title: t('Tap Roll'), text: t('You need exactly 3.') },
    pick: { title: t('Tap your token'), text: t('The 5 is too many.') },
    move: () => ({ title: t('Tap your token'), text: t('The 5 is too many.') }),
    done: () => ({ title: t('You win!'), text: '', mood: 'laugh' }),
  },
];
