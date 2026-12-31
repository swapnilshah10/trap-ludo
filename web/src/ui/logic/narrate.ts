// Turns game events into plain sentences that also say why something happened.
import type { GameEvent, GameView, Seat } from '../../net/protocol';

export interface Cast { names: Record<Seat, string>; you: Seat | null }

export const nameOf = ({ names, you }: Cast, seat: Seat): string => (seat === you ? 'You' : names[seat] ?? 'Someone');

const cells = (n: number): string => `${n} ${n === 1 ? 'cell' : 'cells'}`;

// [weight, sentence]: the ticker shows the heaviest one, readers hear them all.
function sentence(e: GameEvent, cast: Cast, view: GameView): [number, string] | null {
  const you = (seat: Seat) => seat === cast.you;
  const name = (seat: Seat) => cast.names[seat] ?? 'Someone';
  switch (e.type) {
    case 'rolled': return [1, `${nameOf(cast, e.seat)} rolled ${e.dice[0]} and ${e.dice[1]}.`];
    case 'moved': return [2, e.from < 0
      ? (you(e.seat) ? 'Out of the yard.' : `${name(e.seat)} left the yard.`)
      : `${nameOf(cast, e.seat)} moved ${cells(e.to - e.from)}.`];
    case 'placed': return [2, `${nameOf(cast, e.seat)} planted three flags.`];
    case 'placement_done': return [3, 'All traps are set. Mind your step.'];
    case 'no_move': {
      if (!you(e.seat)) return [3, `${name(e.seat)} had no move.`];
      const tokens = view.seats.find((s) => s.seat === e.seat)?.tokens ?? [];
      return [3, tokens.some((t) => t === -1) && tokens.every((t) => t === -1 || t === 56)
        ? 'No move. You need a 1 or a 6 to leave the yard.'
        : 'No move. Neither die fits, so the turn passes.'];
    }
    case 'slid': {
      const n = cells(Math.abs(e.to - e.from));
      if (e.kind === 'snake') return [3, you(e.seat) ? `Snake! Back ${n}.` : `Snake! ${name(e.seat)} slides back ${n}.`];
      return [3, you(e.seat) ? `Ladder! Up ${n}.` : `Ladder! ${name(e.seat)} climbs ${n}.`];
    }
    case 'bluffed':
      if (you(e.seat)) return [4, `${name(e.owner)}’s flag was a fake. You are safe.`];
      return [4, you(e.owner) ? `${name(e.seat)} found your fake. That flag is gone.` : `${name(e.seat)} found ${name(e.owner)}’s fake.`];
    case 'reached_home': return [4, you(e.seat) ? 'Your token is home!' : `${name(e.seat)} brought a token home.`];
    case 'captured':
      if (you(e.seat)) return [4, `Knocked out by ${name(e.by)}. Back to the yard.`];
      return [4, `${nameOf(cast, e.by)} knocked out ${name(e.seat)}.`];
    case 'trapped':
      if (you(e.seat)) return [5, `Trapped by ${name(e.owner)}. Back to the yard.`];
      return [5, you(e.owner) ? `${name(e.seat)} fell into your trap!` : `${name(e.seat)} fell into ${name(e.owner)}’s trap!`];
    case 'won': return [6, you(e.seat) ? 'You win!' : `${name(e.seat)} wins!`];
    case 'bonus': return [0, you(e.seat) ? 'Roll again.' : `${name(e.seat)} rolls again.`];
    case 'turn': return [0, you(e.seat) ? 'Your turn.' : `${name(e.seat)}’s turn.`];
    case 'markers_removed': return null;
  }
}

function involves(e: GameEvent, cast: Cast): boolean {
  if (cast.you === null) return true; // one shared screen: everybody is here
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
  const again = bonus && !twoPeople && 'seat' in bonus.e && bonus.e.seat !== cast.you ? 'One more roll.' : bonus?.text;
  return {
    headline: [main?.text, again].filter(Boolean).join(' '),
    full: lines.map((l) => l.text).join(' '),
    verdict: main !== null && main.weight >= VERDICT && main.e.type !== 'placement_done' && involves(main.e, cast),
  };
}
