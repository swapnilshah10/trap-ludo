import { useEffect, useRef } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import { Button } from '../ui/controls';
import type { HistoryGame } from './api-types';
import { facts, opponents, outcome, when } from './format';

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
      <h2 id="acc-games">{t('Your games')}</h2>
      {games.length === 0
        ? <p className="acc-small">{t('No games to list yet.')}</p>
        : <ol ref={list} className="acc-games">{games.map((g) => <Game key={g.id} game={g} />)}</ol>}
      <p role="alert" className="acc-error">{more === 'failed' && t('Those games did not arrive. Try once more.')}</p>
      {next && (
        <Button className="wide" aria-disabled={more === 'loading'} onClick={() => { asked.current = games.length; void onMore(); }}>
          {more === 'loading' ? t('Fetching…') : t('Show older games')}
        </Button>
      )}
    </section>
  );
}

function Game({ game: g }: { game: HistoryGame }) {
  const you = g.players.find((p) => p.you);
  return (
    <li tabIndex={-1}>
      <Emblem seat={you?.seat ?? 0} size={44} mood={g.won ? 'laugh' : g.finished ? 'sad' : 'calm'} />
      <div>
        <p className="acc-game-top"><strong className={g.won ? 'won' : ''}>{outcome(g)}</strong> <time dateTime={g.ended_at}>{when(g.ended_at)}</time></p>
        <p>{t('against {names}', { names: opponents(g) })}</p>
        <p className="acc-facts">{facts(g)}</p>
      </div>
    </li>
  );
}
