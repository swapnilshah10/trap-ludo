// WebSocket client: connects, keeps the line alive, and gets back into the
// room after a drop. It knows nothing about game state.
import type { ClientMsg, ServerMsg } from './protocol';

export type ConnStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';

// The part of WebSocket we use, so tests and the mock can stand in for it.
export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e?: { code: number }) => void) | null;
  send(text: string): void;
  close(): void;
}

export type Hello = Extract<ClientMsg, { type: 'create' | 'join' | 'resume' | 'daily' }>;

/** Why the last try failed, and when the next one starts. For the screen that waits. */
export interface Trouble { fault: string; retryAt: number }

export interface ClientHandlers {
  onStatus(status: ConnStatus, failedTries: number, trouble?: Trouble): void;
  onMessage(msg: ServerMsg): void;
  // How to get back into the current room. Null when we are in no room.
  resume(): Hello | null;
  // The line dropped after create or join was sent and before the answer.
  // Sending it again could take a second seat, so the player decides. A daily
  // run is the same run however often it is asked for.
  onHelloLost(): void;
  // The same seat was opened in another tab. Coming back by ourselves would
  // make the two tabs throw each other out forever.
  onReplaced(): void;
}

const CLOSE_REPLACED = 4000; // CLOSE_REPLACED in crates/server/src/hub.rs

const PING_EVERY = 12_000;
const SILENT_LIMIT = 30_000;
const PROBE_LIMIT = 4_000;
const OPEN_LIMIT = 6_000; // a network without internet can leave a socket hanging
const BACKOFF = [400, 1_000, 2_000, 4_000, 8_000];

export class Client {
  private socket: SocketLike | null = null;
  private status: ConnStatus = 'idle';
  private hello: Hello | null = null;
  private awaitingReply = false;
  private failedTries = 0;
  private lastHeard = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private probeTimer: ReturnType<typeof setTimeout> | undefined;
  private openTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    // Told what the socket is for and how often it has failed.
    private readonly makeSocket: (hello: Hello | null, failedTries: number) => SocketLike,
    private readonly handlers: ClientHandlers,
    // Something that should be done before the first connection, if anything.
    private ready: Promise<unknown> | null = null,
  ) {}

  connect(hello: Hello): void {
    this.stop();
    this.hello = hello;
    this.setStatus('connecting');
    if (!this.ready) return this.open();
    void this.ready.then(() => {
      this.ready = null;
      if (this.hello === hello) this.open();
    });
  }

  // False when the line is down: game actions are never queued, because they
  // could be stale by the time the line is back.
  send(msg: ClientMsg): boolean {
    if (this.status !== 'open' || !this.socket) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }

  stop(): void {
    this.detach();
    this.hello = null;
    this.awaitingReply = false;
    this.failedTries = 0;
    this.setStatus('idle');
  }

  // Call when the page is shown again or the network is back.
  wake(): void {
    if (this.status === 'open') {
      const before = this.lastHeard;
      this.send({ type: 'ping' });
      clearTimeout(this.probeTimer);
      this.probeTimer = setTimeout(() => {
        if (this.lastHeard === before) this.dropped('silent');
      }, PROBE_LIMIT);
    } else if (this.retryTimer !== undefined) {
      this.open();
    }
  }

  private open(): void {
    this.detach();
    const socket = this.makeSocket(this.hello, this.failedTries);
    this.socket = socket;
    this.lastHeard = Date.now();

    this.openTimer = setTimeout(() => this.dropped('timeout'), OPEN_LIMIT);

    socket.onopen = () => {
      clearTimeout(this.openTimer);
      if (this.hello) {
        socket.send(JSON.stringify(this.hello));
        this.awaitingReply = true;
      }
      this.pingTimer = setInterval(() => {
        if (Date.now() - this.lastHeard > SILENT_LIMIT) this.dropped('silent');
        else socket.send(JSON.stringify({ type: 'ping' } satisfies ClientMsg));
      }, PING_EVERY);
    };

    socket.onmessage = (e) => {
      this.lastHeard = Date.now();
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(e.data)) as ServerMsg;
      } catch {
        return;
      }
      if (this.awaitingReply && (msg.type === 'joined' || msg.type === 'error')) {
        this.awaitingReply = false;
        this.hello = null;
        this.failedTries = 0;
        this.setStatus('open');
      }
      this.handlers.onMessage(msg);
    };

    socket.onclose = (e) => {
      if (e?.code !== CLOSE_REPLACED) return this.dropped(e?.code ? `ws_${e.code}` : 'closed');
      this.stop();
      this.handlers.onReplaced();
    };
  }

  private dropped(fault: string): void {
    this.detach();
    if (this.awaitingReply && this.hello?.type !== 'resume' && this.hello?.type !== 'daily') {
      this.stop();
      this.handlers.onHelloLost();
      return;
    }
    this.awaitingReply = false;
    this.hello = this.handlers.resume() ?? this.hello;
    if (!this.hello) {
      this.stop();
      return;
    }
    const wait = BACKOFF[Math.min(this.failedTries, BACKOFF.length - 1)]!;
    this.failedTries += 1;
    // Spread the retries so that a server restart is not hit by everyone at once.
    const delay = wait * (0.75 + Math.random() / 2);
    this.retryTimer = setTimeout(() => this.open(), delay);
    this.setStatus(this.status === 'connecting' ? 'connecting' : 'reconnecting', { fault, retryAt: Date.now() + delay });
  }

  private detach(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.probeTimer);
    clearTimeout(this.openTimer);
    clearInterval(this.pingTimer);
    this.retryTimer = undefined;
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
  }

  private setStatus(status: ConnStatus, trouble?: Trouble): void {
    this.status = status;
    this.handlers.onStatus(status, this.failedTries, trouble);
  }
}
