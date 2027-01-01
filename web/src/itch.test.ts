// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const callsIn = async (mode: string) => {
  const calls: string[] = [];
  vi.stubEnv('MODE', mode);
  vi.stubGlobal('fetch', (url: string) => { calls.push(url); return Promise.reject(new Error('offline')); });
  const [{ loadMe }, { track }, { site }] = await Promise.all([import('./account/me'), import('./account/track'), import('./itch')]);
  const asked = loadMe();
  track('visit');
  await vi.advanceTimersByTimeAsync(60_000); // the API waits between its tries
  await asked;
  return { calls, origin: site().origin };
};

it('asks our server for nothing in the itch.io build, and shares the full site', async () => {
  expect(await callsIn('itch')).toEqual({ calls: [], origin: 'https://ludo.silentkillerop.me' });
});

it('still asks it everywhere else', async () => {
  const { calls, origin } = await callsIn('test');
  expect(calls).toEqual(expect.arrayContaining(['/api/me', '/api/track']));
  expect(origin).toBe(location.origin);
});
