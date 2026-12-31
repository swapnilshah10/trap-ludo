import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { HistoryGame, HistoryPage, Rival, Stats } from './api-types';

const PAGE = 10;
type Loaded = { stats: Stats; rivals: Rival[]; games: HistoryGame[]; next: string | null };
export type RecordState = { kind: 'loading' } | { kind: 'failed' } | ({ kind: 'ready' } & Loaded);

// Everything on the page comes together: the same database holds both.
export function useRecord() {
  const [state, setState] = useState<RecordState>({ kind: 'loading' });
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const stop = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    stop.current?.abort();
    const { signal } = (stop.current = new AbortController());
    setState({ kind: 'loading' });
    Promise.all([api<Stats>('/me/stats', { signal }), api<Rival[]>('/me/rivals', { signal }), api<HistoryPage>(`/me/games?limit=${PAGE}`, { signal })]).then(
      ([stats, rivals, page]) => { if (!signal.aborted) setState({ kind: 'ready', stats, rivals, ...page }); },
      () => { if (!signal.aborted) setState({ kind: 'failed' }); },
    );
  }, []);
  useEffect(() => { load(); return () => stop.current?.abort(); }, [load]);

  const next = state.kind === 'ready' ? state.next : null;
  const loadMore = async (): Promise<void> => {
    const signal = stop.current?.signal;
    if (!next || more === 'loading') return;
    setMore('loading');
    try {
      const page = await api<HistoryPage>(`/me/games?before=${encodeURIComponent(next)}&limit=${PAGE}`, { signal });
      if (signal?.aborted) return;
      setState((s) => {
        if (s.kind !== 'ready') return s;
        const known = new Set(s.games.map((g) => g.id));
        return { ...s, games: [...s.games, ...page.games.filter((g) => !known.has(g.id))], next: page.next };
      });
      setMore('idle');
    } catch {
      if (!signal?.aborted) setMore('failed');
    }
  };
  return { state, load, more, loadMore };
}
