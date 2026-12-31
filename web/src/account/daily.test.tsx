// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Daily, Me } from './api-types';

const NOON = Date.UTC(2027, 0, 9, 6, 30); // 9 January, noon in India: board 10
const ME: Me = { user: null, google_client_id: 'client', saving: true };
const answer = (more: Partial<Daily> = {}): Daily => ({
  number: 10, resets_at: '2027-01-09T18:30:00Z', mine: null, streak: 3, best_streak: 5, players: 40, better_than: null,
  recent: [{ number: 8, rolls: 30 }, { number: 9, rolls: 25 }, { number: 10, rolls: null }], ...more,
});
let daily: () => [number, unknown] | 'offline';
let calls: string[];
let me: Me;

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  vi.resetModules();
  localStorage.clear();
  calls = [];
  me = ME;
  daily = () => [200, answer()];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    const a = url === '/api/me' ? [200, me] as const : url === '/api/daily' ? daily() : [204, null] as const;
    if (a === 'offline') throw new TypeError('Failed to fetch');
    return new Response(a[0] === 204 ? null : JSON.stringify(a[1]), { status: a[0] });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const open = async (finished: { number: number; rolls: number } | null = null) => {
  const { DailyPage } = await import('./index');
  const onPlay = vi.fn();
  render(<StrictMode><DailyPage onBack={vi.fn()} onPlay={onPlay} finished={finished} /></StrictMode>);
  await run(10);
  return onPlay;
};
const button = (name: string) => screen.queryByRole('button', { name });
const keep = (d: Daily) => localStorage.setItem('trapludo.daily', JSON.stringify(d));

describe('the clock', () => {
  it('changes the board at midnight in India', async () => {
    const { boardNumber } = await import('./daily');
    expect(boardNumber(Date.UTC(2026, 11, 30, 18, 29))).toBe(1);
    expect(boardNumber(Date.UTC(2026, 11, 31, 18, 29))).toBe(1);
    expect(boardNumber(Date.UTC(2026, 11, 31, 18, 30))).toBe(2);
    expect(boardNumber(NOON)).toBe(10);
  });
});

describe('the teaser of the home screen', () => {
  const teaser = async () => {
    const { useDailyTeaser } = await import('./index');
    let got: ReturnType<typeof useDailyTeaser> | undefined;
    const Probe = () => { got = useDailyTeaser(); return null; };
    render(<Probe />);
    return got;
  };
  it('knows the streak without a request', async () => {
    keep(answer({ mine: 21, streak: 4 }));
    expect(await teaser()).toEqual({ number: 10, played: 21, streak: 4 });
    expect(calls).toEqual([]);
  });
  it('keeps yesterday’s streak until the board of today is missed', async () => {
    keep(answer({ number: 9, mine: 25, streak: 3 }));
    expect(await teaser()).toEqual({ number: 10, played: null, streak: 3 });
    vi.setSystemTime(NOON + 86_400_000);
    cleanup();
    expect(await teaser()).toEqual({ number: 11, played: null, streak: 0 });
  });
  it('has no streak when yesterday was only looked at, and ignores broken storage', async () => {
    keep(answer({ number: 9, mine: null, streak: 2 }));
    expect((await teaser())?.streak).toBe(0);
    vi.resetModules();
    localStorage.setItem('trapludo.daily', '{"number":"x"}');
    expect(await teaser()).toEqual({ number: 10, played: null, streak: 0 });
  });
});

describe('the daily page', () => {
  it('offers the board of today', async () => {
    const onPlay = await open();
    expect(screen.getByText('Board 10')).toBeTruthy();
    expect(screen.getByText('Next board in 12 h')).toBeTruthy();
    expect(screen.getByText('Streak: 3 days')).toBeTruthy();
    fireEvent.click(button('Play today’s board')!);
    expect(onPlay).toHaveBeenCalledOnce();
    expect(button('Sign in')).toBeTruthy();
  });

  it('lets people play while the database sleeps', async () => {
    daily = () => [503, { error: 'unavailable' }];
    await open();
    await run(15_000);
    expect(button('Play today’s board')).toBeTruthy();
  });

  it('does not offer the board without a connection', async () => {
    daily = () => 'offline';
    await open();
    await run(3000);
    expect(button('Play today’s board')).toBeNull();
    expect(screen.getByText(/needs a connection/)).toBeTruthy();
    daily = () => [200, answer()];
    fireEvent.click(button('Try again')!);
    await run(10);
    expect(button('Play today’s board')).toBeTruthy();
  });

  it('asks nothing when the device says that it is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await open();
    expect(calls).not.toContain('/api/daily');
    expect(screen.getByText(/needs a connection/)).toBeTruthy();
  });

  it('shows a finished run at once, then the comparison, and reports it once', async () => {
    daily = () => [503, { error: 'unavailable' }];
    await open({ number: 10, rolls: 21 });
    expect(screen.getByText('21', { selector: '.acc-rolls b' })).toBeTruthy();
    expect(button('Play today’s board')).toBeNull();
    daily = () => [200, answer({ mine: 21, streak: 4, better_than: 75 })];
    await run(2000);
    expect(screen.getByText('Better than 75% of today’s players')).toBeTruthy();
    expect(screen.getByText('Streak: 4 days')).toBeTruthy();
    await run(6000);
    const sent = vi.mocked(fetch).mock.calls.filter(([u]) => u === '/api/track').map(([, i]) => String(i?.body)).join();
    expect(sent.match(/daily_finish/g)).toHaveLength(1);
  });

  it('says that the first run counts', async () => {
    daily = () => [200, answer({ mine: 19 })];
    await open({ number: 10, rolls: 30 });
    expect(screen.getByText('19', { selector: '.acc-rolls b' })).toBeTruthy();
    expect(screen.getByText('Your first run counts. This one took 30 rolls.')).toBeTruthy();
  });

  it('does not claim that a run was saved when it was not', async () => {
    me = { ...ME, saving: false };
    daily = () => [200, answer({ streak: 0, players: 0 })];
    await open({ number: 10, rolls: 21 });
    expect(screen.getByText(/was not saved/)).toBeTruthy();
    expect(button('Share my result')).toBeTruthy();
  });

  it('offers the new board after a run that ended past midnight', async () => {
    await open({ number: 9, rolls: 21 });
    expect(screen.getByText(/You finished board 9 in 21 rolls/)).toBeTruthy();
    expect(button('Play today’s board')).toBeTruthy();
  });

  it('moves on to the next board when the time comes', async () => {
    daily = () => (Date.now() < NOON + 12 * 3_600_000 ? [200, answer({ mine: 21 })] : [200, answer({ number: 11, resets_at: '2027-01-10T18:30:00Z' })]);
    await open();
    expect(button('Play today’s board')).toBeNull();
    await run(12 * 3_600_000 + 20_000);
    expect(screen.getByText('Board 11')).toBeTruthy();
    expect(button('Play today’s board')).toBeTruthy();
  });

  it('finds friendly words for every comparison', async () => {
    const { comparison } = await import('./DailyPage');
    expect(comparison({ players: 1, better_than: null })).toMatch(/first one/);
    expect(comparison({ players: 3, better_than: null })).toMatch(/3 players have finished/);
    expect(comparison({ players: 9, better_than: 0 })).toMatch(/tough one/);
    expect(comparison({ players: 9, better_than: 100 })).toMatch(/Nobody did better/);
  });
});

describe('small things', () => {
  it('asks Google for a sharp picture, and leaves other addresses alone', async () => {
    const { sharpPicture } = await import('./Avatar');
    expect(sharpPicture('https://lh3.googleusercontent.com/a/abc=s96-c', 64)).toBe('https://lh3.googleusercontent.com/a/abc=s192-c');
    expect(sharpPicture('https://lh3.googleusercontent.com/a/s96-c/photo.jpg', 32)).toBe('https://lh3.googleusercontent.com/a/s96-c/photo.jpg');
    expect(sharpPicture('data:image/png;base64,AA=s96-c', 64)).toBe('data:image/png;base64,AA=s96-c');
  });

  it('words the record against a rival so that other winners fit in', async () => {
    const { Rivals } = await import('./StatsView');
    const rival = (name: string) => ({ name, games: 5, wins: 2, losses: 1, trapped_them: 3, trapped_me: 0 });
    render(<Rivals rivals={['A', 'B', 'C', 'D', 'E', 'F'].map(rival)} />);
    expect(screen.getAllByText('5 games: you won 2, they won 1')).toHaveLength(5);
    expect(screen.getAllByText('Traps: yours caught 3, theirs caught 0')).toHaveLength(5);
    fireEvent.click(button('Show all 6 rivals')!);
    expect(screen.getAllByText('You lead')).toHaveLength(6);
  });
});
