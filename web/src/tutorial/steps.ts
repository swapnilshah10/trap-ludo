// The script of the lesson: a position, the die and the words for each step.
// What a move leads to is never written here; the referee works it out.
import type { Mood } from '../board/Emblem';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { type Game, HOME, LAYOUT, cellOf, newGame } from './referee';

export const YOU: Seat = 0;
export const RIVAL: Seat = 2;
export const NAMES: Record<Seat, string> = { [YOU]: t('You'), [RIVAL]: t('Milo') };

// Milo's trap. The learner steps on it without ever seeing it.
export const RIVAL_TRAP = 7;

export interface Line { title: string; text: string; mood?: Mood } // text may be empty

interface Base {
  name: string;
  /** The position at the start of the step, given how the step before it ended. */
  start: (before: Game) => Game;
}
export interface TellStep extends Base { kind: 'tell'; say: Line; button: string }
export interface PlayStep extends Base {
  kind: 'play';
  die: number;
  token: number; // the token to tap; a forced move plays itself
  roll: Line;
  pick: Line;
  otherToken?: string; // after a tap on a token that is not wanted
  done: Line;
  card?: boolean;
  mark?: number; // the cell this step is about, ringed until the move is made
}
export interface PlaceStep extends Base { kind: 'place'; pick: Line; confirm: Line; done: Line }
export interface WatchStep extends Base { kind: 'watch'; die: (before: Game) => number; wait: Line; done: Line }
export type Step = TellStep | PlayStep | PlaceStep | WatchStep;

/** A fresh turn for `turn`, with tokens as given and the traps left as they were. */
function later(game: Game, turn: Seat, you: number[], rival: number[]): Game {
  const hidden = (seat: Seat) => {
    const traps = game.traps.filter((x) => x.owner === seat).length;
    return { armed: traps > 0, traps };
  };
  return {
    ...game,
    view: {
      ...game.view, phase: 'rolling', turn, die: null, legal: [], rolls_used: 0, ranking: [], winners: [],
      seats: [{ seat: YOU, placed: true, ...hidden(YOU), tokens: you }, { seat: RIVAL, placed: true, ...hidden(RIVAL), tokens: rival }],
    },
  };
}

const practice = (you: number[], rival: number[]) => (): Game => later(newGame([YOU, RIVAL]), YOU, you, rival);

const NO_REST = new Set([...LAYOUT.ladders, ...LAYOUT.snakes].map(([foot]) => foot));

/** Where Milo waits, and the number that takes Milo into the learner's trap. */
export function ambush(trap: number): { from: number; die: number } {
  const at = (trap - 13 * RIVAL + 52) % 52;
  const ways = [4, 3, 5, 2, 6, 1].filter((die) => {
    const cell = cellOf(RIVAL, at - die);
    return cell !== null && !NO_REST.has(cell);
  });
  // Your start cell is safe to share, but two tokens there look crowded.
  const die = ways.find((d) => cellOf(RIVAL, at - d) !== 0) ?? ways[0];
  if (die === undefined) throw new Error('no way into the trap');
  return { from: at - die, die };
}

export const trapOf = (game: Game, seat: Seat): number => game.traps.find((x) => x.owner === seat)!.cell;

export const STEPS: Step[] = [
  {
    kind: 'tell', name: t('The goal'), start: practice([0, -1], [0, -1]),
    say: { title: t('Get both tokens home first'), text: t('Once around, then up your red lane.') },
    button: t('Start'),
  },
  {
    kind: 'play', name: t('Roll and climb'), start: practice([0, 16], [-1, -1]),
    die: 2, token: 0, mark: 2,
    roll: { title: t('One die'), text: t('Tap Roll.') },
    pick: { title: t('Tap the token near the ladder'), text: t('A 2 takes it to the foot.') },
    otherToken: t('Try the one near the ladder.'),
    done: { title: t('Up you go!'), text: t('Stop at the foot and you climb.'), mood: 'laugh' },
  },
  {
    kind: 'play', name: t('Dodge the snake'), start: practice([9, 20], [-1, -1]),
    die: 3, token: 1, mark: 12,
    roll: { title: t('A snake waits ahead'), text: '' },
    pick: { title: t('Tap the other token'), text: t('A 3 puts this one on the snake’s head.') },
    otherToken: t('That one slides down the snake. Tap the other.'),
    done: { title: t('Snake dodged!'), text: t('Only its head bites.'), mood: 'laugh' },
  },
  {
    kind: 'place', name: t('Hide your trap'), start: () => newGame([YOU, RIVAL]),
    pick: { title: t('Hide your trap'), text: t('Tap any cell with a plus.') },
    confirm: { title: t('Tap Hide it'), text: t('After that nobody can see it.') },
    done: { title: t('Trap hidden!'), text: t('Nobody can see it. It never hurts you.') },
  },
  {
    kind: 'watch', name: t('Your trap works'),
    start: (before) => later(before, RIVAL, [0, -1], [ambush(trapOf(before, YOU)).from, -1]),
    die: (game) => ambush(trapOf(game, YOU)).die,
    wait: { title: t('Watch Milo…'), text: t('Do you remember where your trap is?') },
    done: { title: t('Snap!'), text: t('Your trap sent Milo back to the yard.'), mood: 'laugh' },
  },
  {
    kind: 'play', name: t('Hidden traps'),
    start: () => later({ ...newGame([YOU, RIVAL]), traps: [{ owner: RIVAL, cell: RIVAL_TRAP }] }, YOU, [3, 23], [30, -1]),
    die: 4, token: 0, card: true,
    roll: { title: t('Milo hid a trap too'), text: t('You cannot see it.') },
    pick: { title: t('Move this token'), text: t('The path looks clear.') },
    otherToken: t('Try the other one. Be brave!'),
    done: { title: t('Caught!'), text: t('Back to the yard, with one more roll.'), mood: 'sad' },
  },
  {
    kind: 'play', name: t('Knock out a rival'), start: (before) => later(before, YOU, [20, 30], [50, -1]),
    die: 4, token: 0, mark: 24,
    roll: { title: t('Catch Milo!'), text: '' },
    pick: { title: t('Tap the token behind Milo'), text: t('It stops right on Milo.') },
    otherToken: t('Try the one behind Milo.'),
    done: { title: t('Knock-out!'), text: t('Tokens on star and start cells are safe.'), mood: 'laugh' },
  },
  {
    kind: 'play', name: t('Home!'), start: (before) => later(before, YOU, [HOME, 53], [31, -1]),
    die: 3, token: 1,
    roll: { title: t('You need exactly 3'), text: '' },
    pick: { title: t('Only one move'), text: t('So it plays itself.') },
    done: { title: t('You win!'), text: t('One move only? It plays itself.'), mood: 'laugh' },
  },
];
