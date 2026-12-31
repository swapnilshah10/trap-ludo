// The funny line on the results screen. Every claim in it comes from the tally.
import { t } from '../../i18n';
import type { Seat } from '../../net/protocol';
import type { Counts, Tally } from '../../net/tally';
import type { Cast } from './narrate';

function top(counts: Counts): { seat: Seat; n: number } | null {
  let best: { seat: Seat; n: number } | null = null;
  for (const [seat, n] of Object.entries(counts)) {
    if (n > (best?.n ?? 0)) best = { seat: Number(seat), n };
  }
  return best;
}

export function funnyLine(tally: Tally, { names, you }: Cast): string {
  const called = (seat: Seat) => names[seat] ?? t('Someone');
  // After a lost connection the counts are only a lower limit.
  const times = (n: number): string =>
    tally.partial
      ? (n === 1 ? t('at least once') : n === 2 ? t('at least twice') : t('at least {n} times', { n }))
      : (n === 1 ? t('once') : n === 2 ? t('twice') : t('{n} times', { n }));
  const lines: string[] = [];

  const trap = tally.traps[0];
  if (trap) {
    const values = { name: called(trap.victim), owner: called(trap.owner) };
    lines.push(
      trap.victim === you ? t('You walked straight into {owner}’s trap.', values)
      : trap.owner === you ? t('{name} walked straight into your trap.', values)
      : t('{name} walked straight into {owner}’s trap.', values),
    );
  }
  const victim = top(tally.sentBack);
  if (victim && victim.n >= 2) {
    const values = { name: called(victim.seat), times: times(victim.n) };
    lines.push(victim.seat === you
      ? t('You went back to the yard {times} and still blame the dice.', values)
      : t('{name} went back to the yard {times} and still blames the dice.', values));
  }
  const nervous = top(tally.fakesHit);
  if (nervous) {
    const values = { name: called(nervous.seat), times: times(nervous.n) };
    lines.push(nervous.seat === you
      ? t('You stepped on a fake {times} and lived to tell it.', values)
      : t('{name} stepped on a fake {times} and lived to tell it.', values));
  }
  const snack = top(tally.snakes);
  if (snack) {
    const values = { name: called(snack.seat), times: times(snack.n) };
    lines.push(snack.seat === you ? t('The snakes had you for lunch {times}.', values) : t('The snakes had {name} for lunch {times}.', values));
  }

  if (lines.length > 0) return lines.slice(0, 2).join(' ');
  return tally.partial
    ? t('You missed part of this one, so ask the others who cheated.')
    : t('Nobody fell for anything. Suspiciously peaceful.');
}
