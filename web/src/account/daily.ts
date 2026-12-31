// The daily board in this browser: the last answer of the server is kept, so
// that the home screen knows the streak without asking.
import { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useOnline } from '../ui/useOnline';
import { api, type FailCode, failCode } from './api';
import type { Daily } from './api-types';

const KEY = 'trapludo.daily';
const DAY = 86_400_000;
const FIRST = Date.UTC(2026, 11, 30, 18, 30); // board 1 starts at midnight in India, like every board after it

export const boardNumber = (now = Date.now()): number => Math.max(1, Math.floor((now - FIRST) / DAY) + 1);
export const boardEnds = (number: number): number => FIRST + number * DAY;

const isDaily = (x: Partial<Daily> | null): x is Daily =>
  typeof x?.number === 'number' && typeof x.streak === 'number' && (x.mine === null || typeof x.mine === 'number') && Array.isArray(x.recent);

function read(): Daily | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return isDaily(kept) ? kept : null;
  } catch {
    return null;
  }
}
const useStore = create<{ kept: Daily | null }>(() => ({ kept: read() }));

export function keepDaily(kept: Daily | null): void {
  useStore.setState({ kept });
  try {
    if (kept) localStorage.setItem(KEY, JSON.stringify(kept));
    else localStorage.removeItem(KEY);
  } catch { /* storage is blocked: it lasts for this visit */ }
}

/** What the last answer means for board `number`. A streak ends when a board is missed. */
export function dailyAt(kept: Daily | null, number: number): { played: number | null; streak: number } {
  if (kept?.number === number) return { played: kept.mine, streak: kept.streak };
  return { played: null, streak: kept?.number === number - 1 && kept.mine !== null ? kept.streak : 0 };
}

/** For the home screen. Never sends a request. */
export function useDailyTeaser(): { number: number; played: number | null; streak: number } {
  const kept = useStore((s) => s.kept);
  const number = boardNumber();
  return { number, ...dailyAt(kept, number) };
}

/** Counts a finished run at once. The next answer of the server replaces it. */
export function finishDaily({ number, rolls }: { number: number; rolls: number }): void {
  const { kept } = useStore.getState();
  if (kept && kept.number > number) return;
  const before = dailyAt(kept, number);
  if (before.played !== null) return; // the first finished run counts
  const streak = before.streak + 1;
  keepDaily({
    number, resets_at: new Date(boardEnds(number)).toISOString(), mine: rolls, streak, best_streak: Math.max(streak, kept?.best_streak ?? 0),
    players: 0, better_than: null,
    recent: [...(kept?.recent ?? []).filter((r) => r.number !== number), { number, rolls }].slice(-7),
  });
}

/** `fresh` is what the server says now; `kept` may be from an earlier visit. */
export function useDaily(): { kept: Daily | null; fresh: boolean; state: 'loading' | 'ready' | FailCode; load: () => void } {
  const kept = useStore((s) => s.kept);
  const [state, setState] = useState<'loading' | 'ready' | FailCode>('loading');
  const stop = useRef<AbortController | null>(null);
  const online = useOnline();
  const load = useCallback(() => {
    stop.current?.abort();
    const { signal } = (stop.current = new AbortController());
    setState('loading');
    api<Daily>('/daily', { signal }).then(
      (daily) => { if (!signal.aborted) { keepDaily(daily); setState('ready'); } },
      (e: unknown) => { if (!signal.aborted) setState(failCode(e)); },
    );
  }, []);
  useEffect(() => {
    if (online) load();
    return () => stop.current?.abort();
  }, [load, online]);
  return { kept, fresh: state === 'ready', state: online ? state : 'offline', load };
}
