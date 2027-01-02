// The one store of the app: on the server, or on the game in this browser when
// there is no connection.
import { loadMe } from '../account';
import type { Hello, SocketLike } from './client';
import { createGameStore } from './store';

function realSocket(): SocketLike {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return new WebSocket(`${scheme}://${location.host}/ws`) as unknown as SocketLike;
}

/** The room code of a game that runs in this browser. Server codes have no L or O. */
export const OFFLINE_CODE = 'LOCAL';

// Everybody sits at this device, and the bots are small enough to live here.
const canPlayHere = (hello: Hello | null): boolean => {
  if (hello?.type === 'resume') return hello.code === OFFLINE_CODE;
  if (hello?.type !== 'create' || hello.bots.includes('hard')) return false;
  return hello.mode === 'local' || hello.bots.length === hello.players - 1;
};

// Set for one connection, when the player gives up on the server.
let onDevice = false;
export const nextGameHere = (): void => { onDevice = true; };

// The module is loaded when it is needed, so messages may have to wait for it.
function offlineSocket(): SocketLike {
  let inner: SocketLike | null = null;
  let closed = false;
  const socket: SocketLike = {
    onopen: null, onmessage: null, onclose: null,
    send: (text) => inner?.send(text),
    close: () => { closed = true; inner?.close(); },
  };
  import('../offline').then(({ makeOfflineSocket }) => {
    if (closed) return;
    inner = makeOfflineSocket();
    inner.onopen = () => socket.onopen?.();
    inner.onmessage = (e) => socket.onmessage?.(e);
    inner.onclose = (e) => socket.onclose?.(e);
  }).catch(() => { if (!closed) socket.onclose?.(); });
  return socket;
}

function makeSocket(hello: Hello | null, failedTries: number): SocketLike {
  const here = canPlayHere(hello) && (onDevice || hello?.type === 'resume' || !navigator.onLine || failedTries > 0);
  onDevice = false;
  return here ? offlineSocket() : realSocket();
}

// Asking who we are also sets the cookie that links games to this browser, so
// the first connection waits for it, but never longer than a second.
const ready = Promise.race([
  loadMe().catch(() => undefined),
  new Promise((done) => setTimeout(done, 1000)),
]);

export const useGame = createGameStore({ makeSocket, ready });
