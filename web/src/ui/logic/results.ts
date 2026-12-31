// The funny line on the results screen. Every claim in it comes from the tally.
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

const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export function funnyLine(tally: Tally, { names, you }: Cast): string {
  const atLeast = tally.partial ? 'at least ' : '';
  const who = (seat: Seat) => (seat === you ? 'You' : names[seat] ?? 'Someone');
  const lines: string[] = [];

  const trap = tally.traps[0];
  if (trap) {
    const owner = trap.owner === you ? 'your' : `${who(trap.owner)}’s`;
    lines.push(`${who(trap.victim)} walked straight into ${owner} trap.`);
  }
  const victim = top(tally.sentBack);
  if (victim && victim.n >= 2) {
    lines.push(`${who(victim.seat)} went back to the yard ${atLeast}${times(victim.n)} and still ${victim.seat === you ? 'blame' : 'blames'} the dice.`);
  }
  const nervous = top(tally.fakesHit);
  if (nervous) lines.push(`${who(nervous.seat)} stepped on a fake ${atLeast}${times(nervous.n)} and lived to tell it.`);
  const snack = top(tally.snakes);
  if (snack) lines.push(`The snakes had ${snack.seat === you ? 'you' : who(snack.seat)} for lunch ${atLeast}${times(snack.n)}.`);

  if (lines.length > 0) return lines.slice(0, 2).join(' ');
  return tally.partial
    ? 'You missed part of this one, so ask the others who cheated.'
    : 'Nobody fell for anything. Suspiciously peaceful.';
}
