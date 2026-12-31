import { useEffect, useRef } from 'react';
import { Emblem } from '../board';
import { Button } from '../ui/controls';
import type { HistoryGame } from './api-types';
import { count, duration, opponents, outcome, when } from './format';

interface Props { games: HistoryGame[]; next: string | null; more: 'idle' | 'loading' | 'failed'; onMore: () => Promise<void> }

export function History({ games, next, more, onMore }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const asked = useRef<number | null>(null); // how many games there were before "Show more"
  useEffect(() => {
    const before = asked.current;
    if (before === null || games.length <= before) return;
    asked.current = null;
    (list.current?.children[before] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [games.length]);

  return (
    <section aria-labelledby="acc-games">
      <h2 id="acc-games">Your games</h2>
      {games.length === 0
        ? <p className="acc-small">No games to list yet.</p>
        : <ol ref={list} className="acc-games">{games.map((g) => <Game key={g.id} game={g} />)}</ol>}
      <p role="alert" className="acc-error">{more === 'failed' && 'Those games did not arrive. Try once more.'}</p>
      {next && (
        <Button className="wide" aria-disabled={more === 'loading'} onClick={() => { asked.current = games.length; void onMore(); }}>
          {more === 'loading' ? 'Fetching…' : 'Show older games'}
        </Button>
      )}
    </section>
  );
}

function Game({ game: g }: { game: HistoryGame }) {
  const you = g.players.find((p) => p.you);
  const facts = [
    duration(g.seconds),
    g.traps_landed > 0 && `${count(g.traps_landed, 'trap')} landed`,
    g.times_trapped > 0 && `trapped ${g.times_trapped === 1 ? 'once' : `${g.times_trapped} times`}`,
    g.captures > 0 && `knocked out ${g.captures}`,
  ].filter(Boolean);
  return (
    <li tabIndex={-1}>
      <Emblem seat={you?.seat ?? 0} size={44} mood={g.won ? 'laugh' : g.finished ? 'sad' : 'calm'} />
      <div>
        <p className="acc-game-top"><strong className={g.won ? 'won' : ''}>{outcome(g)}</strong> <time dateTime={g.ended_at}>{when(g.ended_at)}</time></p>
        <p>against {opponents(g)}</p>
        <p className="acc-facts">{facts.join(', ')}</p>
      </div>
    </li>
  );
}
