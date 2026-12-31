// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HistoryGame, Me, Stats } from './api-types';

const none = { games: 0, wins: 0 };
const STATS: Stats = {
  total: { games: 9, wins: 4 }, vs_people: none, vs_bots: { easy: { games: 9, wins: 4 }, medium: none, hard: none },
  current_streak: 1, best_streak: 2, traps_landed: 7, bluffs_called: 1, times_trapped: 1, captures: 1, times_captured: 1,
  snakes: 1, ladders: 1, fakes_believed: 5, play_seconds: 3700, fastest_win_seconds: null,
};
const game = (id: string): HistoryGame => ({
  id, ended_at: '2026-12-20T10:00:00Z', seconds: 300, finished: true, won: false, traps_landed: 0, times_trapped: 0, captures: 0,
  players: [{ seat: 0, name: 'Me', bot: null, place: 2, you: true }, { seat: 1, name: `Rival ${id}`, bot: 'easy', place: 1, you: false }],
});
const GUEST: Me = { user: null, google_client_id: 'client', saving: true };
const ADA: Me = { ...GUEST, user: { name: 'Ada', picture: null, since: '2026-12-01T00:00:00Z' } };

type Answer = [status: number, body?: unknown] | 'offline' | (() => Answer);
let answers: Record<string, Answer>;
let calls: { key: string; init: RequestInit | undefined }[];
const called = (key: string) => calls.filter((c) => c.key.startsWith(key));

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules(); // every test starts with a fresh store and a fresh queue
  localStorage.clear();
  document.head.innerHTML = '';
  delete window.google;
  vi.stubGlobal('scrollTo', vi.fn());
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  calls = [];
  answers = { 'GET /me': [200, ADA], 'GET /me/stats': [200, STATS], 'GET /me/rivals': [200, []], 'GET /me/games': [200, { games: [game('1')], next: null }], 'POST /track': [204] };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace('/api', '')}`;
    calls.push({ key, init });
    let a = answers[key] ?? answers[key.split('?')[0]!] ?? [400, { error: 'bad_request' }];
    while (typeof a === 'function') a = a();
    if (a === 'offline') throw new TypeError('Failed to fetch');
    return new Response(a[0] === 204 ? null : JSON.stringify(a[1]), { status: a[0] });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await run(10); };
const openMe = async () => {
  const { MePage } = await import('./index');
  render(<StrictMode><MePage onBack={vi.fn()} onPlay={vi.fn()} /></StrictMode>);
  await run(10);
};

describe('track', () => {
  const load = async () => (await import('./track')).track;

  it('sends one batch a little later, with keepalive and the header', async () => {
    const track = await load();
    track('visit');
    track('tutorial_step', '3');
    expect(calls).toHaveLength(0);
    await run(6000);
    expect(calls).toHaveLength(1);
    const { init } = calls[0]!;
    expect(init).toMatchObject({ method: 'POST', keepalive: true, headers: { 'X-Trap-Ludo': '1' } });
    expect(JSON.parse(String(init!.body))).toEqual({ events: [{ name: 'visit' }, { name: 'tutorial_step', value: '3' }] });
  });

  it('never puts more than 20 events in a call and cuts long values', async () => {
    const track = await load();
    for (let i = 0; i < 45; i++) track('tutorial_step', 'x'.repeat(80));
    await run(6000);
    const sizes = calls.map((c) => JSON.parse(String(c.init!.body)).events);
    expect(sizes.map((e) => e.length)).toEqual([20, 20, 5]);
    expect(sizes[0][0].value).toHaveLength(24);
  });

  it('sends at once when the page goes away', async () => {
    const track = await load();
    track('visit');
    window.dispatchEvent(new Event('pagehide'));
    expect(calls).toHaveLength(1);
  });

  it('tries again while the database sleeps, then gives up, and never throws', async () => {
    const track = await load();
    answers['POST /track'] = [503, { error: 'unavailable' }];
    track('visit');
    await run(120000);
    expect(calls).toHaveLength(3);
    vi.stubGlobal('fetch', () => { throw new Error('no fetch'); });
    expect(() => track('visit')).not.toThrow();
    expect(() => track('nonsense' as 'visit')).not.toThrow();
  });

  it('does not repeat events the server refused', async () => {
    const track = await load();
    answers['POST /track'] = [429, { error: 'rate_limited' }];
    track('visit');
    await run(60000);
    expect(calls).toHaveLength(1);
  });
});

describe('who am I', () => {
  it('asks once for many screens, and loadMe never rejects', async () => {
    const { AccountButton, loadMe } = await import('./index');
    render(<><AccountButton /><AccountButton /></>);
    void loadMe();
    await run(10);
    expect(called('GET /me')).toHaveLength(1);
    expect(screen.getAllByText('Ada')).toHaveLength(2);
    answers['GET /me'] = 'offline';
    const again = loadMe();
    await run(2000);
    await expect(again).resolves.toBeUndefined();
    expect(screen.getAllByText('Ada')).toHaveLength(2);
  });

  it('hides sign-in without a client id', async () => {
    answers['GET /me'] = [200, { ...GUEST, google_client_id: null }];
    const { AccountButton, SignInPrompt } = await import('./index');
    render(<><AccountButton /><SignInPrompt /></>);
    await run(10);
    expect(screen.queryByText(/sign in/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'My stats' })).toBeTruthy();
  });
});

describe('the stats page', () => {
  it('waits for a sleeping database, says so, and then shows the numbers', async () => {
    let asleep = true;
    answers['GET /me/stats'] = () => (asleep ? [503, { error: 'unavailable' }] : [200, STATS]);
    answers['GET /me/games'] = () => (asleep ? [503, { error: 'unavailable' }] : [200, { games: [game('1')], next: null }]);
    await openMe();
    await run(2000);
    expect(screen.getByText(/Waking the scorekeeper/)).toBeTruthy();
    asleep = false;
    await run(4000);
    expect(screen.getByText('9 games played')).toBeTruthy();
    expect(screen.getByText('against Rival 1 (easy bot)')).toBeTruthy();
  });

  it('gives up in the end and offers another try', async () => {
    answers['GET /me/stats'] = [503, { error: 'unavailable' }];
    await openMe();
    await run(15000);
    expect(screen.getByText(/cannot reach the scorekeeper/).getAttribute('role')).toBe('alert');
    answers['GET /me/stats'] = [200, STATS];
    await press('Try again');
    expect(screen.getByText('9 games played')).toBeTruthy();
  });

  it('treats an HTML answer as no answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { status: 200 })));
    await openMe();
    await run(5000);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('loads older games once each, and keeps the list when that fails', async () => {
    answers['GET /me/games'] = [200, { games: [game('1'), game('2')], next: '2' }];
    answers['GET /me/games?before=2&limit=10'] = [429, { error: 'rate_limited' }];
    await openMe();
    await press('Show older games');
    expect(screen.getByText(/did not arrive/)).toBeTruthy();
    expect(screen.getAllByText(/^against/)).toHaveLength(2);
    answers['GET /me/games?before=2&limit=10'] = [200, { games: [game('2'), game('3')], next: null }];
    await press('Show older games');
    expect(screen.getAllByText(/^against/)).toHaveLength(3);
    expect(document.activeElement?.textContent).toMatch('Rival 3');
    expect(screen.queryByRole('button', { name: 'Show older games' })).toBeNull();
  });

  it('greets a new player and a guest', async () => {
    answers['GET /me'] = [200, GUEST];
    answers['GET /me/stats'] = [200, { ...STATS, total: none }];
    answers['GET /me/games'] = [200, { games: [], next: null }];
    await openMe();
    expect(screen.getByText('A clean sheet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeTruthy();
    expect(screen.queryByText('Delete my account')).toBeNull();
  });

  it('renames, and keeps the form with an error when the server refuses', async () => {
    await openMe();
    await press('Change name');
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Ash ' } });
    await press('Save');
    expect(screen.getByText(/That did not work/)).toBeTruthy();
    answers['PATCH /me'] = [200, { ...ADA, user: { ...ADA.user!, name: 'Ash' } }];
    await press('Save');
    expect(JSON.parse(String(called('PATCH /me')[1]!.init!.body))).toEqual({ name: 'Ash' });
    expect(screen.getByText('Name saved.')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Change name');
  });
});

describe('deleting the account', () => {
  const dialogDelete = () => press('Delete');

  it('asks first, and deletes nothing when the player keeps it', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    await openMe();
    await press('Delete my account');
    expect(screen.getByRole('dialog').textContent).toMatch(/your name, picture, email and Google account id/);
    expect(screen.getByRole('dialog').textContent).toMatch(/Your name in them becomes “Player”/);
    await press('Keep it');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(called('DELETE /me')).toHaveLength(0);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('deletes, becomes a guest and says so', async () => {
    answers['DELETE /me'] = () => { answers['GET /me'] = [200, GUEST]; return [204]; };
    await openMe();
    await press('Delete my account');
    await dialogDelete();
    await run(50);
    expect(called('DELETE /me')[0]!.init).toMatchObject({ headers: { 'X-Trap-Ludo': '1' } });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Your account is deleted.');
    expect(screen.getByText('You play as a guest.')).toBeTruthy();
  });

  it('never claims success after a lost answer, and does not repeat the request by itself', async () => {
    answers['DELETE /me'] = 'offline';
    await openMe();
    await press('Delete my account');
    await dialogDelete();
    await run(15000);
    expect(called('DELETE /me')).toHaveLength(1);
    expect(screen.getByText(/cannot reach the game server/)).toBeTruthy();
    expect(screen.queryByText('Your account is deleted.')).toBeNull();
  });

  it('stays unsure when a second try after a lost answer finds no session', async () => {
    answers['DELETE /me'] = 'offline';
    await openMe();
    await press('Delete my account');
    await dialogDelete();
    answers['DELETE /me'] = () => { answers['GET /me'] = [200, GUEST]; return [401, { error: 'not_signed_in' }]; };
    await dialogDelete();
    await run(50);
    expect(document.activeElement?.textContent).toBe('You are signed out. If your account still shows after you sign in again, it was not deleted.');
    expect(screen.queryByText(/nothing was changed|account is deleted/)).toBeNull();
    expect(screen.getByText('You play as a guest.')).toBeTruthy();
  });
});

describe('signing in', () => {
  let answer: (r: { credential: string }) => void;
  const fakeGoogle = () => {
    window.google = { accounts: { id: { initialize: (c) => { answer = c.callback; }, renderButton: (box) => { box.append(document.createElement('hr')); } } } };
  };
  const script = () => document.querySelector<HTMLScriptElement>('script[src^="https://accounts.google.com"]');
  const openDialog = async () => {
    answers['GET /me'] = [200, GUEST];
    const { AccountButton } = await import('./index');
    render(<StrictMode><AccountButton /></StrictMode>);
    await run(10);
    expect(script()).toBeNull(); // nothing from Google before the player asks
    await press('Sign in');
  };

  it('loads Google on request and signs in', async () => {
    await openDialog();
    fakeGoogle();
    await act(async () => { script()!.onload!(new Event('load')); });
    answers['POST /auth/google'] = [200, ADA];
    await act(async () => { answer({ credential: 'token' }); });
    await run(10);
    expect(JSON.parse(String(called('POST /auth/google')[0]!.init!.body))).toEqual({ credential: 'token' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Ada')).toBeTruthy();
  });

  it('explains a blocked script and can try again', async () => {
    await openDialog();
    await act(async () => { script()!.dispatchEvent(new Event('error')); });
    expect(screen.getByRole('alert').textContent).toMatch(/did not load/);
    expect(script()).toBeNull();
    await press('Try again');
    expect(script()).not.toBeNull();
  });

  it('keeps the answer of Google when our server is away', async () => {
    fakeGoogle();
    await openDialog();
    answers['POST /auth/google'] = [503, { error: 'unavailable' }];
    await act(async () => { answer({ credential: 'token' }); });
    await run(15000);
    expect(screen.getByRole('alert').textContent).toMatch(/did not wake up/);
    answers['POST /auth/google'] = [200, ADA];
    await press('Try again');
    expect(screen.getByText('Ada')).toBeTruthy();
  });

  it('asks for a new sign-in after a bad token', async () => {
    fakeGoogle();
    await openDialog();
    answers['POST /auth/google'] = [401, { error: 'bad_token' }];
    await act(async () => { answer({ credential: 'token' }); });
    await run(10);
    expect(screen.getByRole('alert').textContent).toMatch(/did not check out/);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offers the card once a day, and thanks after signing in', async () => {
    fakeGoogle();
    answers['GET /me'] = [200, GUEST];
    answers['POST /auth/google'] = [200, ADA];
    const { SignInPrompt } = await import('./index');
    const first = render(<StrictMode><SignInPrompt /></StrictMode>);
    await run(10);
    await press('Sign in');
    await act(async () => { answer({ credential: 'token' }); });
    await run(10);
    expect(screen.getByRole('status').textContent).toMatch(/Your stats are safe/);
    first.unmount();
    vi.resetModules();
    const { SignInPrompt: Again } = await import('./index');
    const { container } = render(<Again />);
    await run(10);
    expect(container.textContent).toBe('');
  });
});
