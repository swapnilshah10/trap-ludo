// A pretend /api and a pretend Google for the demo page. Nothing leaves the browser.
import { boardEnds, boardNumber } from '../daily';
import type { Daily, HistoryGame, HistoryPage, Me, Rival, Stats } from '../api-types';

const ago = (hours: number) => new Date(Date.now() - hours * 3600e3).toISOString();
const NAMES = ['Ada', 'Rob', 'Mia', 'Kit'];

export const STATS: Stats = {
  total: { games: 42, wins: 23 },
  vs_people: { games: 12, wins: 5 },
  vs_bots: { easy: { games: 15, wins: 13 }, medium: { games: 8, wins: 4 }, hard: { games: 7, wins: 1 } },
  current_streak: 3, best_streak: 6, traps_landed: 31, bluffs_called: 18, times_trapped: 14,
  captures: 57, times_captured: 49, snakes: 38, ladders: 44, fakes_believed: 26, play_seconds: 30360, fastest_win_seconds: 372,
};
const none = { games: 0, wins: 0 };
const NO_STATS: Stats = {
  total: none, vs_people: none, vs_bots: { easy: none, medium: none, hard: none }, current_streak: 0, best_streak: 0,
  traps_landed: 0, bluffs_called: 0, times_trapped: 0, captures: 0, times_captured: 0, snakes: 0, ladders: 0, fakes_believed: 0,
  play_seconds: 0, fastest_win_seconds: null,
};

export const GAMES: HistoryGame[] = Array.from({ length: 27 }, (_, i) => {
  const size = 2 + (i % 3);
  const finished = i % 9 !== 5;
  const place = 1 + ((i * 2) % size);
  return {
    id: `g${i}`, ended_at: ago(i * i * 3 + 1), seconds: 340 + i * 47, finished, won: finished && place === 1,
    traps_landed: i % 3, times_trapped: (i + 1) % 3, captures: i % 4,
    players: Array.from({ length: size }, (_, seat) => ({
      seat, name: seat === i % size ? 'You there' : NAMES[seat]!, you: seat === i % size,
      bot: seat !== i % size && i % 2 ? (['easy', 'medium', 'hard'] as const)[i % 3]! : null,
      place: finished ? (seat === i % size ? place : ((seat + 1) % size) + 1) : null,
    })),
  };
});

export const RIVALS: Rival[] = [
  { name: 'Rob', games: 12, wins: 7, losses: 3, trapped_them: 9, trapped_me: 4 },
  { name: 'Maximiliana-Josephine the Great', games: 8, wins: 2, losses: 5, trapped_them: 1, trapped_me: 6 },
  { name: '👨‍👩‍👧‍👦 Mia', games: 5, wins: 2, losses: 2, trapped_them: 0, trapped_me: 0 },
  ...['Kit', 'Leo', 'Zoe', 'Sam'].map((name) => ({ name, games: 1, wins: 0, losses: 1, trapped_them: 1, trapped_me: 0 })),
];

function daily(): Daily {
  const today = boardNumber() + 40; // so that there is a past
  const mine = has('played') || has('finished') ? 23 : null;
  const past = [31, 27, null, 24, 35, 29];
  return {
    number: today, resets_at: new Date(boardEnds(boardNumber())).toISOString(), mine,
    streak: has('new') ? (mine ? 1 : 0) : mine ? 4 : 3, best_streak: has('new') ? 1 : 9,
    players: has('few') ? 3 : has('first') ? 1 : 212, better_than: mine === null || has('few') || has('first') ? null : has('worst') ? 0 : 75,
    recent: [...(has('new') ? [] : past.map((rolls, i) => ({ number: today - 6 + i, rolls }))), { number: today, rolls: mine }],
  };
}
const NOTHING = (): Daily => ({ ...daily(), mine: null, streak: 0, best_streak: 0, players: 0, better_than: null, recent: [{ number: boardNumber() + 40, rolls: null }] });

// A made-up picture, so the demo needs no network.
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2e77f0"/><circle cx="32" cy="26" r="13" fill="#ffffff"/><path d="M8 64C8 44 56 44 56 64Z" fill="#ffb51f"/></svg>')}`;

const guest: Me = { user: null, google_client_id: 'demo', saving: true };
const player: Me = { ...guest, user: { name: 'Ada Moss', picture: PICTURE, since: '2026-12-02T10:00:00Z' } };

const has = (flag: string) => new URLSearchParams(location.search).has(flag);
export const FLAGS: [flag: string, what: string][] = [
  ['guest', 'guest with games'], ['new', 'no games yet'], ['noclient', 'no Google client id'], ['nosaving', 'no database'],
  ['asleep', 'database wakes after 5 s'], ['down', 'server never answers'], ['badtoken', 'sign-in refused'], ['blocked', 'Google blocked'],
  ['faildelete', 'delete fails'], ['nopicture', 'no picture'],
  ['played', 'daily board done earlier'], ['finished', 'daily board finished now'], ['few', '3 players today'], ['first', 'first today'], ['worst', 'nobody was slower'],
];

export function installFakes(): void {
  let me: Me = has('guest') ? guest : player;
  if (has('noclient')) me = { ...me, google_client_id: null };
  if (has('nosaving')) me = { ...me, saving: false };
  if (has('nopicture') && me.user) me = { ...me, user: { ...me.user, picture: null } };
  const wakesAt = Date.now() + (has('asleep') ? 5000 : 0);
  const real = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    const url = new URL(String(input), location.href);
    if (!url.pathname.startsWith('/api/')) return real(input, init);
    await new Promise((done) => setTimeout(done, 250));
    const reply = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
    const key = `${init?.method ?? 'GET'} ${url.pathname.slice(4)}`;
    if (key === 'POST /track') { console.info('track', init?.body); return reply(null, 204); }
    if (has('down')) throw new TypeError('no network');
    if (key === 'GET /me') return reply(me);
    if (Date.now() < wakesAt) return reply({ error: 'unavailable' }, 503);
    switch (key) {
      case 'POST /auth/google':
        if (has('badtoken')) return reply({ error: 'bad_token' }, 401);
        return reply((me = { ...me, user: player.user }));
      case 'POST /auth/logout': return reply((me = { ...me, user: null }));
      case 'PATCH /me': return reply((me = { ...me, user: { ...me.user!, name: JSON.parse(String(init!.body)).name } }));
      case 'DELETE /me':
        if (has('faildelete')) return reply({ error: 'rate_limited' }, 429);
        me = { ...me, user: null };
        return reply(null, 204);
      case 'GET /me/stats': return reply(has('new') ? NO_STATS : STATS);
      case 'GET /me/rivals': return reply(has('new') ? [] : RIVALS);
      case 'GET /daily': return reply(has('nosaving') ? NOTHING() : daily());
      case 'GET /me/games': {
        const from = GAMES.findIndex((g) => g.id === url.searchParams.get('before')) + 1;
        const size = Number(url.searchParams.get('limit') ?? 20);
        const games = has('new') ? [] : GAMES.slice(from, from + size);
        const next = !has('new') && from + size < GAMES.length ? games.at(-1)!.id : null;
        return reply({ games, next } satisfies HistoryPage);
      }
      default: return reply({ error: 'bad_request' }, 400);
    }
  };

  if (has('blocked')) return; // then the real loader runs, and the demo's policy stops it
  let answer: (r: { credential: string }) => void = () => undefined;
  window.google = { accounts: { id: {
    initialize: (config) => { answer = config.callback; },
    renderButton: (box, options) => {
      const b = document.createElement('button');
      b.textContent = 'Demo stand-in for Google’s button';
      b.style.cssText = `width:${String(options.width)}px;height:44px;background:#fff;color:#1f1f1f;border:1px solid #747775;border-radius:4px;font:500 14px sans-serif`;
      b.onclick = () => { (options.click_listener as () => void)(); if (!has('popupclosed')) setTimeout(() => answer({ credential: 'demo' }), 400); };
      box.append(b);
    },
  } } };
}
