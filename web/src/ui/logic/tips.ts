// Short tips for the first games, each at the moment it matters.
import { t } from '../../i18n';
import type { GameView, Move } from '../../net/protocol';
import { forcedMove } from './turn';

export type TipId = 'token' | 'trap' | 'snake' | 'ladder' | 'bonus';
export interface Tip { id: TipId; text: string }

const LAST_TRACK_STEP = 50;

// The snake or ladder at the end of a legal move.
export function reachOf(view: GameView, { token }: Move): 'snake' | 'ladder' | null {
  const seat = view.turn;
  const from = view.seats.find((s) => s.seat === seat)?.tokens[token] ?? -1;
  const to = from < 0 ? 0 : from + (view.die ?? 0);
  if (to > LAST_TRACK_STEP) return null;
  const cell = (13 * seat + to) % 52;
  if (view.layout.snakes.some(([head]) => head === cell)) return 'snake';
  return view.layout.ladders.some(([foot]) => foot === cell) ? 'ladder' : null;
}

// Tips come only when there is a choice: everything else plays by itself.
export function tipFor(view: GameView, seen: readonly TipId[]): Tip | null {
  if (view.phase !== 'moving' || forcedMove(view)) return null;
  const tips: Tip[] = [];
  if (view.rolls_used > 1) {
    tips.push({ id: 'bonus', text: view.options.traps === 'mixed'
      ? t('A six, a knock-out or a token home earns one more roll.')
      : t('A six, a knock-out, a token home or a fall into a trap earns one more roll.') });
  }
  tips.push({ id: 'token', text: t('The ring shows where a token will stop. Tap the token to move it.') });
  tips.push({ id: 'trap', text: t('Hidden traps wait on some cells. Nobody can see them.') });
  const reach = view.legal.map((m) => reachOf(view, m));
  if (reach.includes('snake')) tips.push({ id: 'snake', text: t('A snake’s head is in reach. Stop there and you slide down to its tail.') });
  if (reach.includes('ladder')) tips.push({ id: 'ladder', text: t('The foot of a ladder is in reach. Stop there and you climb to the top.') });
  return tips.find((x) => !seen.includes(x.id)) ?? null;
}
