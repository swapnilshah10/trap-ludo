// Short tips for the first games, each at the moment it matters.
import { t } from '../../i18n';
import type { GameView, Move, Seat } from '../../net/protocol';
import { partnerOf } from './narrate';

export type TipId = 'roll' | 'pick' | 'token' | 'flag' | 'snake' | 'ladder' | 'bonus';
export interface Tip { id: TipId; text: string }

export interface Reach { slide: 'snake' | 'ladder' | null; flagOwner: Seat | null }

const TRACK = 52;
const LAST_TRACK_STEP = 50;

// What waits at the end of a legal move.
export function reachOf(view: GameView, { token, die }: Move): Reach {
  const seat = view.turn;
  const from = view.seats.find((s) => s.seat === seat)?.tokens[token] ?? -1;
  const to = from < 0 ? 0 : from + (view.dice?.[die] ?? 0);
  if (to > LAST_TRACK_STEP) return { slide: null, flagOwner: null };
  let cell = (13 * seat + to) % TRACK;
  const snake = view.layout.snakes.find(([head]) => head === cell);
  const ladder = view.layout.ladders.find(([foot]) => foot === cell);
  cell = (snake ?? ladder)?.[1] ?? cell;
  return {
    slide: snake ? 'snake' : ladder ? 'ladder' : null,
    flagOwner: view.markers.find((m) => m.cell === cell && m.owner !== seat && !(view.options.teams && m.owner === partnerOf(seat)))?.owner ?? null,
  };
}

export function tipFor(view: GameView, die: number | null, names: Record<Seat, string>, seen: readonly TipId[]): Tip | null {
  const tips: Tip[] = [];
  if (view.phase === 'rolling') {
    tips.push(view.rolls_used > 0
      ? view.options.traps === 'mixed'
        ? { id: 'bonus', text: t('A six, a knock-out or a token home earns one more roll.') }
        : { id: 'bonus', text: t('A six, a knock-out, a token home or a fall into a trap earns one more roll.') }
      : { id: 'roll', text: t('Tap Roll. You get two dice, but you use only one of them.') });
  } else if (view.phase === 'moving') {
    tips.push(die === null
      ? { id: 'pick', text: t('Tap the die you want to use. The other one is thrown away.') }
      : { id: 'token', text: t('The ring shows where a token will stop. Tap the token to move it.') });
    const reach = view.legal.filter((m) => die === null || m.die === die).map((m) => reachOf(view, m));
    const owner = reach.find((r) => r.flagOwner !== null)?.flagOwner;
    if (owner != null) tips.push({ id: 'flag', text: t('You can reach {owner}’s flag. It is a real trap or a fake. Dare or dodge?', { owner: names[owner] ?? t('Someone') }) });
    if (reach.some((r) => r.slide === 'snake')) tips.push({ id: 'snake', text: t('A snake’s head is in reach. Stop there and you slide down to its tail.') });
    if (reach.some((r) => r.slide === 'ladder')) tips.push({ id: 'ladder', text: t('The foot of a ladder is in reach. Stop there and you climb to the top.') });
  }
  return tips.find((t) => !seen.includes(t.id)) ?? null;
}
