// The one store of the app, on the real server or on the dev mock.
import { loadMe } from '../account';
import type { SocketLike } from './client';
import { createGameStore } from './store';

let mockSocket: (() => SocketLike) | null = null;
if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) {
  mockSocket = (await import('./mock')).makeMockSocket;
}

function realSocket(): SocketLike {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return new WebSocket(`${scheme}://${location.host}/ws`) as unknown as SocketLike;
}

// Asking who we are also sets the cookie that links games to this browser, so
// the first connection waits for it, but never longer than a second.
const ready = Promise.race([
  loadMe().catch(() => undefined),
  new Promise((done) => setTimeout(done, 1000)),
]);

export const useGame = createGameStore({ makeSocket: mockSocket ?? realSocket, ready });
