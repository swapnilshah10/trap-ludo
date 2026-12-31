// Turns game events into plain sentences that also say why something happened.
import { t } from '../../i18n';
import type { GameEvent, GameView, Seat } from '../../net/protocol';

export interface Cast { names: Record<Seat, string>; you: Seat | null }

export const nameOf = ({ names, you }: Cast, seat: Seat): string => (seat === you ? t('You') : names[seat] ?? t('Someone'));

/** Partners sit opposite each other: 0 and 2 against 1 and 3. */
export const partnerOf = (seat: Seat): Seat => (seat + 2) % 4;

// [weight, sentence]: the ticker shows the heaviest one, readers hear them all.
function sentence(e: GameEvent, cast: Cast, view: GameView): [number, string] | null {
  const you = (seat: Seat) => seat === cast.you;
  const called = (seat: Seat) => cast.names[seat] ?? t('Someone');
  const name = 'seat' in e ? called(e.seat) : '';
  switch (e.type) {
    case 'rolled': {
      const [a, b] = e.dice;
      return [1, you(e.seat) ? t('You rolled {a} and {b}.', { a, b }) : t('{name} rolled {a} and {b}.', { name, a, b })];
    }
    case 'moved': {
      if (e.from < 0) return [2, you(e.seat) ? t('Out of the yard.') : t('{name} left the yard.', { name })];
      const n = e.to - e.from;
      if (you(e.seat)) return [2, n === 1 ? t('You moved 1 cell.') : t('You moved {n} cells.', { n })];
      return [2, n === 1 ? t('{name} moved 1 cell.', { name }) : t('{name} moved {n} cells.', { name, n })];
    }
    case 'placed': return [2, you(e.seat) ? t('You planted three flags.') : t('{name} planted three flags.', { name })];
    case 'placement_done': return [3, t('All traps are set. Mind your step.')];
    case 'no_move': {
      if (!you(e.seat)) return [3, t('{name} had no move.', { name })];
      const tokens = view.seats.find((s) => s.seat === e.seat)?.tokens ?? [];
      return [3, tokens.some((x) => x === -1) && tokens.every((x) => x === -1 || x === 56)
        ? t('No move. You need a 1 or a 6 to leave the yard.')
        : t('No move. Neither die fits, so the turn passes.')];
    }
    case 'slid': {
      const n = Math.abs(e.to - e.from);
      if (e.kind === 'snake') return [3, you(e.seat) ? t('Snake! Back {n} cells.', { n }) : t('Snake! {name} slides back {n} cells.', { name, n })];
      return [3, you(e.seat) ? t('Ladder! Up {n} cells.', { n }) : t('Ladder! {name} climbs {n} cells.', { name, n })];
    }
    case 'bluffed': {
      const owner = called(e.owner);
      if (you(e.seat)) return [4, t('{owner}’s flag was a fake. You are safe.', { owner })];
      return [4, you(e.owner) ? t('{name} found your fake. That flag is gone.', { name }) : t('{name} found {owner}’s fake.', { name, owner })];
    }
    case 'reached_home': return [4, you(e.seat) ? t('Your token is home!') : t('{name} brought a token home.', { name })];
    case 'captured': {
      const by = called(e.by);
      if (you(e.seat)) return [4, t('Knocked out by {by}. Back to the yard.', { by })];
      return [4, you(e.by) ? t('You knocked out {name}.', { name }) : t('{by} knocked out {name}.', { by, name })];
    }
    case 'trapped': return [5, trapped(e, cast)];
    case 'skipped': return [4, you(e.seat) ? t('You are frozen and miss this turn.') : t('{name} is frozen and misses a turn.', { name })];
    // The trap that caused these two has said it already.
    case 'swapped': case 'stolen': return null;
    case 'time_up': return [6, t('Time is up. Last round!')];
    case 'won': return [6, winText(e.seats, cast)];
    case 'bonus': return [0, you(e.seat) ? t('Roll again.') : t('{name} rolls again.', { name })];
    case 'turn': return [0, you(e.seat) ? t('Your turn.') : t('{name}’s turn.', { name })];
    case 'markers_removed': return null;
  }
}

function trapped(e: Extract<GameEvent, { type: 'trapped' }>, { names, you }: Cast): string {
  const values = { name: names[e.seat] ?? t('Someone'), owner: names[e.owner] ?? t('Someone') };
  const who = e.seat === you ? 'victim' : e.owner === you ? 'owner' : 'other';
  switch (e.kind) {
    case 'home': return {
      victim: () => t('Trapped by {owner}. Back to the yard.', values),
      owner: () => t('{name} fell into your trap!', values),
      other: () => t('{name} fell into {owner}’s trap!', values),
    }[who]();
    case 'freeze': return {
      victim: () => t('{owner}’s trap froze you. You miss your next turn.', values),
      owner: () => t('Your trap froze {name}. They miss a turn.', values),
      other: () => t('{owner}’s trap froze {name}.', values),
    }[who]();
    case 'swap': return {
      victim: () => t('{owner}’s trap swapped your token with theirs.', values),
      owner: () => t('Your trap swapped places with {name}!', values),
      other: () => t('{owner}’s trap swapped places with {name}.', values),
    }[who]();
    case 'steal': return {
      victim: () => t('{owner}’s trap took your turn.', values),
      owner: () => t('You took {name}’s turn. Play!', values),
      other: () => t('{owner} took {name}’s turn.', values),
    }[who]();
  }
}

export function winText(seats: Seat[], { names, you }: Cast): string {
  const named = (seat: Seat | undefined) => (seat === undefined ? '' : names[seat] ?? t('Someone'));
  const others = seats.filter((s) => s !== you);
  if (others.length < seats.length) return others.length === 0 ? t('You win!') : t('You and {name} win!', { name: named(others[0]) });
  return seats.length > 1 ? t('{a} and {b} win!', { a: named(seats[0]), b: named(seats[1]) }) : t('{name} wins!', { name: named(seats[0]) });
}

function involves(e: GameEvent, cast: Cast): boolean {
  if (cast.you === null || e.type === 'time_up') return true; // one shared screen: everybody is here
  return ('seat' in e && e.seat === cast.you) || ('owner' in e && e.owner === cast.you) || ('by' in e && e.by === cast.you);
}

export interface Story {
  headline: string;
  full: string;
  verdict: boolean; // something happened to the player, so it deserves attention
}

const VERDICT = 3; // from this weight on

export function narrate(events: GameEvent[], view: GameView, cast: Cast): Story {
  const lines = events.flatMap((e) => {
    const s = sentence(e, cast, view);
    return s ? [{ weight: s[0], text: s[1], e }] : [];
  });
  const main = lines.reduce<(typeof lines)[number] | null>((best, l) => (l.weight > (best?.weight ?? 0) ? l : best), null);
  const bonus = lines.find((l) => l.e.type === 'bonus');
  // With only one player in the story there is no doubt about who rolls again.
  const twoPeople = main?.e.type === 'trapped' || main?.e.type === 'captured' || main?.e.type === 'bluffed';
  const again = bonus && !twoPeople && 'seat' in bonus.e && bonus.e.seat !== cast.you ? t('One more roll.') : bonus?.text;
  return {
    headline: [main?.text, again].filter(Boolean).join(' '),
    full: lines.map((l) => l.text).join(' '),
    verdict: main !== null && main.weight >= VERDICT && main.e.type !== 'placement_done' && involves(main.e, cast),
  };
}
