// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import type { ServerMsg } from '../net/protocol';
import { Engine } from './engine';
import { hasOfflineGame, makeOfflineSocket, OFFLINE_CODE } from './index';

// Each load is a new page: its table is empty.
// The project has no types for Node, and nothing else needs them.
const fs: string = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string): Uint8Array<ArrayBuffer> };
const bytes = readFileSync('src/offline/trap_ludo.wasm');
const load = () => Engine.load(bytes);

function connect() {
  const socket = makeOfflineSocket(load);
  const got: ServerMsg[] = [];
  socket.onmessage = (e) => got.push(JSON.parse(String(e.data)) as ServerMsg);
  const opened = new Promise<void>((resolve) => { socket.onopen = resolve; });
  const ask = async (msg: object) => {
    got.length = 0;
    socket.send(JSON.stringify(msg));
    await Promise.resolve();
    return [...got];
  };
  return { socket, opened, ask };
}

beforeEach(() => localStorage.clear());

it('plays, comes back after a reload, and forgets a game that was left', async () => {
  const a = connect();
  await a.opened;
  const hello = await a.ask({ type: 'create', mode: 'local', players: 2, name: 'Zoë', bots: [] });
  expect(hello.map((m) => m.type)).toEqual(['joined', 'update']);
  const joined = hello[0] as Extract<ServerMsg, { type: 'joined' }>;
  expect(joined.room.code).toBe(OFFLINE_CODE);
  expect(hasOfflineGame()).toBe(true);

  const placed = await a.ask({ type: 'place', seat: 0, cells: [5, 7, 9], real: 0 });
  expect(placed.map((m) => m.type)).toEqual(['update']);
  a.socket.close();

  const b = connect();
  await b.opened;
  const back = await b.ask({ type: 'resume', code: OFFLINE_CODE, key: joined.key });
  expect(back.map((m) => m.type)).toEqual(['joined', 'update']);
  const update = back[1] as Extract<ServerMsg, { type: 'update' }>;
  expect(update.view.seats[0]?.placed).toBe(true);

  expect(await b.ask({ type: 'ping' })).toEqual([{ type: 'pong' }]);
  expect((await b.ask({ type: 'leave' })).map((m) => m.type)).toEqual(['left']);
  expect(hasOfflineGame()).toBe(false);
  b.socket.close();
});

it('rolls different dice with the random numbers of the browser', async () => {
  const table = await load();
  const create = { type: 'create', mode: 'local', players: 2, name: '', bots: [] };
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    table.send(i, JSON.stringify(create));
    for (const seat of [0, 2]) {
      table.send(i, JSON.stringify({ type: 'place', seat, cells: [5, 7, 9], real: 0 }));
    }
    const { messages } = table.send(i, JSON.stringify({ type: 'roll', seat: 0 }));
    const update = messages[0] as Extract<ServerMsg, { type: 'update' }>;
    const roll = update.events.find((e) => e.type === 'rolled') as { dice: [number, number] };
    expect(roll.dice.every((d) => d >= 1 && d <= 6)).toBe(true);
    seen.add(roll.dice.join());
  }
  expect(seen.size).toBeGreaterThan(10);
});

it('reports a file that does not load as a lost connection', async () => {
  // The first test already loaded the engine for this page, so only a new
  // module sees the failure.
  vi.resetModules();
  const fresh = await import('./index');
  const socket = fresh.makeOfflineSocket(() => Promise.reject(new Error('offline')));
  await new Promise<void>((resolve) => { socket.onclose = () => resolve(); });
});
