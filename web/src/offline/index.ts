// A game without a connection: the rules and the bots run in this page. Import
// this module only when it is needed, because it brings the WebAssembly file.
import { held, onHeld } from '../hold';
import type { SocketLike } from '../net/client';
import type { ServerMsg } from '../net/protocol';
import { Engine, type Reply } from './engine';

// The code of every offline room. Codes from the server never contain L or O.
export const OFFLINE_CODE = 'LOCAL';

const SAVED = 'trapludo.offline';

const saved = {
  get(): string | null {
    try {
      return localStorage.getItem(SAVED);
    } catch {
      return null; // Storage is blocked.
    }
  },
  set(text: string | null): void {
    try {
      if (text === null) localStorage.removeItem(SAVED);
      else localStorage.setItem(SAVED, text);
    } catch {
      // Storage is full or blocked: the game goes on, but not after a reload.
    }
  },
};

// Whether `resume` can bring a game back.
export const hasOfflineGame = (): boolean => saved.get() !== null;

async function fetchEngine(): Promise<Engine> {
  const response = await fetch(new URL('./trap_ludo.wasm', import.meta.url));
  if (!response.ok) throw new Error(`trap_ludo.wasm: ${response.status}`);
  return Engine.load(await response.arrayBuffer());
}

let engine: Promise<Engine> | null = null;

function loadEngine(load: () => Promise<Engine>): Promise<Engine> {
  engine ??= load().catch((e: unknown) => {
    engine = null; // The next socket tries again.
    throw e;
  });
  return engine;
}

const away = (): boolean => document.hidden || held();

// Stands in for the WebSocket to the server. Open one at a time. The table
// waits while no socket is open or the page is hidden.
class OfflineSocket implements SocketLike {
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  private table: Engine | null = null;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private unheld: (() => void) | null = null;

  constructor(load: () => Promise<Engine>) {
    loadEngine(load).then(
      (table) => this.open(table),
      () => {
        if (!this.closed) this.onclose?.();
      },
    );
  }

  send(text: string): void {
    if (this.table && !this.closed) this.take(this.table.send(performance.now(), text));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.rest();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.unheld?.();
  }

  private open(table: Engine): void {
    if (this.closed) return;
    this.table = table;
    // After a reload the table is empty, and otherwise this is what it holds.
    const text = saved.get();
    if (text !== null && !table.restore(text)) saved.set(null);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.unheld = onHeld(this.onVisibility);
    this.onopen?.();
  }

  private readonly onVisibility = (): void => {
    if (away()) this.rest();
    else if (this.table) this.take(this.table.wake(performance.now()));
  };

  private rest(): void {
    clearTimeout(this.timer);
    if (!this.table) return;
    this.table.pause(performance.now());
    saved.set(this.table.save());
  }

  private take({ messages, wake }: Reply): void {
    const table = this.table!;
    if (messages.some((m) => m.type !== 'pong')) saved.set(table.save());
    clearTimeout(this.timer);
    if (wake !== null && !away()) {
      const wait = Math.max(0, Math.ceil(wake - performance.now()));
      this.timer = setTimeout(() => this.take(table.tick(performance.now())), wait);
    }
    // Later, like the answers of a real connection.
    if (messages.length > 0) queueMicrotask(() => this.deliver(messages));
  }

  private deliver(messages: ServerMsg[]): void {
    for (const msg of messages) {
      if (this.closed) return;
      this.onmessage?.({ data: JSON.stringify(msg) });
    }
  }
}

// `load` is for tests.
export const makeOfflineSocket = (load = fetchEngine): SocketLike => new OfflineSocket(load);
