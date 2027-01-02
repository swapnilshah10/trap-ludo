// The funny line on the results screen. Every claim in it comes from the tally.
import { t } from '../../i18n';
import type { Seat, Unsprung } from '../../net/protocol';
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
      ? t('You went back to the yard {times} and still blame the die.', values)
      : t('{name} went back to the yard {times} and still blames the die.', values));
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

/** What almost happened at a trap that never went off. */
function nearLine({ owner, near }: Unsprung, { names, you }: Cast): string {
  const called = (seat: Seat) => names[seat] ?? t('Someone');
  const mine = owner === you;
  if (!near) return mine ? t('Nobody came near your trap.') : t('Nobody came near {owner}’s trap.', { owner: called(owner) });
  const values = { name: called(near.seat), owner: called(owner) };
  if (near.beside) {
    return mine ? t('{name} missed your trap by 1 cell.', values)
      : near.seat === you ? t('You missed {owner}’s trap by 1 cell.', values)
      : t('{name} missed {owner}’s trap by 1 cell.', values);
  }
  return mine ? t('{name} jumped right over your trap.', values)
    : near.seat === you ? t('You jumped right over {owner}’s trap.', values)
    : t('{name} jumped right over {owner}’s trap.', values);
}

const MOST_LINES = 3;

/** The best stories first: your own traps, then the ones you got past, then close
 *  calls. That nobody came near is a story only if there is no other, and if no
 *  trap of that player went off. `each` is how many everybody hid. */
export function nearLines(traps: Unsprung[], cast: Cast, each: number): string[] {
  const worth = (x: Unsprung) => (x.owner === cast.you ? 8 : 0) + (x.near?.seat === cast.you && cast.you !== null ? 4 : 0) + (x.near ? 1 : 0) + (x.near?.beside ? 1 : 0);
  const sorted = [...traps].sort((a, b) => worth(b) - worth(a));
  const close = sorted.filter((x) => x.near);
  const untouched = sorted.filter((x) => traps.filter((y) => y.owner === x.owner).length === each);
  return [...new Set((close.length > 0 ? close : untouched.slice(0, 1)).map((x) => nearLine(x, cast)))].slice(0, MOST_LINES);
}
