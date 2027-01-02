import { t } from '../../i18n';
import type { BotLevel, ClientMsg, Options, Seat } from '../../net/protocol';
import type { NewMode } from '../router';
import { CLASSIC, optionsOn } from './options';

export type Count = 2 | 3 | 4;
export interface Draft {
  players: Count; bots: number; level: BotLevel; names: string[]; options: Options;
  before?: Count; // how many players there were when Teams asked for four
  seats?: Seat[]; // pass and play: the animals that were picked, in player order
}

/** The names of the server's bots, by the place of the bot at the table. */
export const BOT_NAMES = ['Rocky', 'Coco', 'Ziggy', 'Momo'];

export const SEATS: Record<Count, Seat[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

/** What the form starts with. Against bots, 3 pieces give a beginner more choices and so a fair chance. */
export const firstDraft = (mode: NewMode): Draft =>
  fitBots(mode, { players: 2, bots: 0, level: 'easy', names: [], options: { ...CLASSIC, pieces: mode === 'bot' ? 3 : 2 } });

/**
 * Gives player `i` the next animal. Whoever had it gets the old one. With two
 * players the other one always sits across, so neither has a head start.
 */
export function nextSeat(seats: readonly Seat[], i: number): Seat[] {
  const to = ((seats[i]! + 1) % 4) as Seat;
  if (seats.length === 2) {
    const across = ((to + 2) % 4) as Seat;
    return i === 0 ? [to, across] : [across, to];
  }
  return seats.map((seat, k) => (k === i ? to : seat === to ? seats[i]! : seat));
}

/** With 1 piece or a game option on, Hard is no better than Medium. */
export const hardHelps = (o: Options): boolean => o.pieces > 1 && optionsOn(o).length === 0;

// How many seats may be bots. The other people need at least one seat.
export function botRange(mode: NewMode, players: Count): [number, number] {
  if (mode === 'bot') return [players - 1, players - 1];
  return [0, players - 2];
}

export function fitBots(mode: NewMode, draft: Draft): Draft {
  const [min, max] = botRange(mode, draft.players);
  return { ...draft, bots: Math.min(max, Math.max(min, draft.bots)) };
}

// Teams need all four seats: asking for one sets the other.
export function changeDraft(mode: NewMode, draft: Draft, part: Partial<Draft>): Draft {
  const next = { ...draft, ...part };
  if (part.players !== undefined) delete next.before;
  if (part.options?.teams) {
    if (draft.players < 4) next.before = draft.players;
    next.players = 4;
  } else if (part.options && draft.options.teams && draft.before) {
    next.players = draft.before; // without Teams, back to what was chosen
    delete next.before;
  } else if (next.players < 4) {
    next.options = { ...next.options, teams: false };
  }
  if (next.players !== draft.players) delete next.seats;
  return fitBots(mode, next);
}

export function createMessage(mode: NewMode, draft: Draft): Extract<ClientMsg, { type: 'create' }> {
  const { players, bots, level, names, options, seats } = draft;
  // Alone against bots the board says "You", as the row above it does.
  const unnamed = (i: number) => (mode === 'bot' ? t('You') : t('Player {n}', { n: i + 1 }));
  const people = Array.from({ length: players - bots }, (_, i) => names[i]?.trim() || unnamed(i));
  const base = { type: 'create', players, name: people[0]!, bots: Array<BotLevel>(bots).fill(level), options } as const;
  return mode === 'local' ? { ...base, mode: 'local', names: people, ...(seats ? { seats } : {}) } : { ...base, mode: 'online' };
}
