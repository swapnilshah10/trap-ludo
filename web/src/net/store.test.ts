// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketLike } from './client';
import type { ClientMsg, GameEvent, GameView, Options, RoomInfo, ServerMsg } from './protocol';
import { roomKeys } from './storage';
import { createGameStore, secondsLeft, unreadIn } from './store';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  static get last() { return FakeSocket.all.at(-1)!; }
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e?: { code: number }) => void) | null = null;
  sent: ClientMsg[] = [];
  closed = false;
  constructor() { FakeSocket.all.push(this); }
  send(text: string) { this.sent.push(JSON.parse(text) as ClientMsg); }
  close() { this.closed = true; }
  get(msg: ServerMsg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
}

const CLASSIC: Options = { length: 'normal', teams: false, traps: 'classic', pieces: 2 };
const room: RoomInfo = { code: 'MANGO', mode: 'online', host: 0, started: true, options: CLASSIC, daily: null, players: [] };
const view = (over: Partial<GameView> = {}): GameView => ({
  phase: 'rolling', layout: { ladders: [], snakes: [], safe: [], placeable: [] },
  seats: [], turn: 0, die: null, legal: [], rolls_used: 0, ranking: [],
  options: CLASSIC, winners: [], frozen: [], rolls_total: 0, traps_each: 1, unsprung: [], ...over,
});
const roll = (seat: number): GameEvent[] => [{ type: 'rolled', seat, die: 2 }];
const update = (seq: number, events = roll(0), over: Partial<GameView> = {}, ms_left: number | null = null, clock_ms: number | null = null): ServerMsg =>
  ({ type: 'update', seq, events, view: view({ rolls_used: seq, ...over }), ms_left, clock_ms });

let clock = 1_000;
function started() {
  const game = createGameStore({ makeSocket: () => new FakeSocket(), now: () => clock });
  game.getState().joinRoom('MANGO', 'Ada');
  FakeSocket.last.onopen!();
  FakeSocket.last.get({ type: 'joined', room, you: 0, key: 'k' });
  FakeSocket.last.get(update(1, [], { phase: 'placing' }));
  return { game, now: () => game.getState() };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  localStorage.clear();
  clock = 1_000;
});
afterEach(() => vi.useRealTimers());

describe('queue of updates', () => {
  it('gives the board one batch at a time, in order, and drops none', () => {
    const { now } = started();
    expect(now().shown?.rolls_used).toBe(1);
    for (const seq of [2, 3, 4]) FakeSocket.last.get(update(seq));
    const seen: number[] = [];
    while (now().batch) {
      const { seq } = now().batch!;
      expect(now().shown?.rolls_used).toBe(seq - 1); // the view before this batch
      seen.push(seq);
      now().batchDone(seq);
    }
    expect(seen).toEqual([2, 3, 4]);
    expect(now().shown?.rolls_used).toBe(4);
  });

  it('ignores a repeated update and a repeated "done"', () => {
    const { now } = started();
    FakeSocket.last.get(update(2));
    FakeSocket.last.get(update(2));
    FakeSocket.last.get(update(3));
    now().batchDone(2);
    now().batchDone(2);
    expect(now().batch?.seq).toBe(3);
    expect(now().queue).toHaveLength(0);
  });

  it('jumps to the latest view when a number is missing', () => {
    const { now } = started();
    FakeSocket.last.get(update(2));
    FakeSocket.last.get(update(3));
    FakeSocket.last.get(update(6));
    expect(now()).toMatchObject({ batch: null, queue: [], seq: 6 });
    expect(now().shown?.rolls_used).toBe(6);
    expect(now().tally.partial).toBe(true);
    now().batchDone(2); // the board finishes an animation we jumped over
    expect(now().shown?.rolls_used).toBe(6);
    FakeSocket.last.get(update(7));
    expect(now().batch?.seq).toBe(7);
  });
});

it('keeps the last roll on the table after the view has dropped it', () => {
  const { now } = started();
  FakeSocket.last.get(update(2, [{ type: 'rolled', seat: 1, die: 3 }, { type: 'no_move', seat: 1 }, { type: 'turn', seat: 2 }]));
  FakeSocket.last.get(update(3, [{ type: 'rolled', seat: 2, die: 5 }]));
  expect(now().roll).toEqual({ seat: 1, die: 3, id: 2 });
  now().batchDone(2);
  expect(now().roll).toEqual({ seat: 2, die: 5, id: 3 });
  now().batchDone(3);
  expect(now().roll).toEqual({ seat: 2, die: 5, id: 3 });
});

describe('lost connection', () => {
  it('reconnects with the key and jumps to the snapshot', () => {
    const { now } = started();
    FakeSocket.last.get(update(2));
    FakeSocket.last.get(update(3));
    FakeSocket.last.onclose!();
    expect(now().status).toBe('reconnecting');
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.last.onopen!();
    expect(FakeSocket.last.sent[0]).toEqual({ type: 'resume', code: 'MANGO', key: 'k' });
    FakeSocket.last.get({ type: 'joined', room, you: 0, key: 'k' });
    FakeSocket.last.get(update(3, [])); // same number as before, still a snapshot
    expect(now()).toMatchObject({ status: 'open', batch: null, queue: [], seq: 3 });
    expect(now().shown?.rolls_used).toBe(3);
    expect(now().tally.partial).toBe(false);
  });

  it('waits longer after every failed try', () => {
    started();
    FakeSocket.last.onclose!();
    vi.advanceTimersByTime(600);
    FakeSocket.last.onclose!();
    vi.advanceTimersByTime(600);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(700);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it('drops a silent line and retries', () => {
    const { now } = started();
    vi.advanceTimersByTime(12_000);
    expect(FakeSocket.last.sent.at(-1)).toEqual({ type: 'ping' });
    vi.advanceTimersByTime(24_000);
    expect(now().status).toBe('reconnecting');
  });

  it('never sends a join twice, because that could take two seats', () => {
    const game = createGameStore({ makeSocket: () => new FakeSocket() });
    game.getState().joinRoom('MANGO', 'Ada');
    FakeSocket.last.onopen!();
    FakeSocket.last.onclose!();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(game.getState()).toMatchObject({ blocked: 'connection_lost', status: 'idle' });
  });

  it('stays away when the seat was opened in another tab', () => {
    const { now } = started();
    FakeSocket.last.get({ type: 'error', code: 'not_in_room' });
    FakeSocket.last.onclose!({ code: 4000 });
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(now().blocked).toBe('replaced');
    expect(roomKeys.get('MANGO')).toBe('k');
  });

  it('forgets the key of a room that is gone', () => {
    roomKeys.save('MANGO', 'old');
    const game = createGameStore({ makeSocket: () => new FakeSocket() });
    game.getState().resumeRoom('MANGO', 'old');
    FakeSocket.last.onopen!();
    FakeSocket.last.get({ type: 'error', code: 'room_not_found' });
    expect(roomKeys.get('MANGO')).toBeNull();
    expect(game.getState().blocked).toBe('room_closed');
  });
});

describe('actions and timer', () => {
  it('sends one action until the server answers', () => {
    const { now } = started();
    now().act({ type: 'roll' });
    now().act({ type: 'roll' });
    expect(FakeSocket.last.sent.filter((m) => m.type === 'roll')).toHaveLength(1);
    FakeSocket.last.get({ type: 'error', code: 'not_your_turn' });
    expect(now()).toMatchObject({ acting: false, notice: { code: 'not_your_turn' } });
  });

  it('measures the deadline from ms_left on the local clock', () => {
    const { now } = started();
    FakeSocket.last.get(update(2, roll(0), {}, 9_500));
    expect(now().deadline).toBe(10_500);
    expect(secondsLeft(now().deadline, 1_000)).toBe(10);
    expect(secondsLeft(now().deadline, 10_400)).toBe(1);
    expect(secondsLeft(now().deadline, 99_000)).toBe(0);
    FakeSocket.last.get(update(3));
    expect(secondsLeft(now().deadline, 1_000)).toBeNull();
  });

  it('starts a fresh tally for a rematch', () => {
    const { now } = started();
    FakeSocket.last.get(update(2, [{ type: 'captured', by: 0, seat: 2, token: 0, cell: 4 }], { phase: 'over' }));
    expect(now().tally.sentBack).toEqual({ 2: 1 });
    const before = now().gameNo;
    FakeSocket.last.get(update(3, [], { phase: 'placing' }));
    expect(now().tally.sentBack).toEqual({});
    expect(now().gameNo).toBe(before + 1);
  });
});

describe('chat', () => {
  const line = (id: number, seat = 1, text = 'hello'): ServerMsg => ({ type: 'chat', line: { id, seat, name: 'Rob', text } });
  const log = (...ids: number[]): ServerMsg => ({ type: 'chat_log', lines: ids.map((id) => ({ id, seat: 1, name: 'Rob', text: 'x' })) });

  it('counts what others wrote since the chat was last open', () => {
    const { now } = started();
    FakeSocket.last.get(log(1, 2)); // older than our visit: not news
    expect(unreadIn(now())).toBe(0);
    FakeSocket.last.get(line(3));
    FakeSocket.last.get(line(4, 0)); // our own line does not mark line 3 as read
    FakeSocket.last.get(line(5));
    expect(unreadIn(now())).toBe(2);
    expect(now().bubbles.map((b) => b.id)).toEqual([4, 5]);
    now().openChat(true);
    FakeSocket.last.get(line(6));
    expect(unreadIn(now())).toBe(0);
    expect(now().bubbles).toHaveLength(0);
  });

  it('counts lines missed while the connection was down, and adds none twice', () => {
    const { now } = started();
    FakeSocket.last.get(log(1));
    FakeSocket.last.get(log(1, 2, 3));
    FakeSocket.last.get(line(3));
    expect(now().chat.map((l) => l.id)).toEqual([1, 2, 3]);
    expect(unreadIn(now())).toBe(2);
  });

  it('keeps a muted player silent, also after a reload, until somebody else sits there', () => {
    const friends: RoomInfo = { ...room, players: [{ seat: 1, name: 'Rob', kind: 'human', level: null, connected: true, autopilot: false, wants_rematch: false, wins: 0 }] };
    const { now } = started();
    FakeSocket.last.get({ type: 'room', room: friends });
    now().toggleMute(1);
    FakeSocket.last.get(line(1));
    FakeSocket.last.get({ type: 'reaction', seat: 1, reaction: 'laugh' });
    expect(now()).toMatchObject({ bubbles: [], stickers: [] });
    expect(unreadIn(now())).toBe(0);
    const again = started().now;
    expect(again().muted).toEqual([1]);
    const kind = 'bot' as const;
    FakeSocket.last.get({ type: 'room', room: friends });
    FakeSocket.last.get({ type: 'room', room: { ...friends, players: [{ ...friends.players[0]!, kind }] } });
    expect(again().muted).toEqual([]);
  });

  it('does not hold up a roll', () => {
    const { now } = started();
    now().act({ type: 'chat', text: 'hi' });
    expect(now().acting).toBe(false);
  });
});

describe('first connection', () => {
  it('waits for the account, and is dropped when the player goes back', async () => {
    let done = () => {};
    const ready = new Promise<void>((r) => { done = r; });
    const game = createGameStore({ makeSocket: () => new FakeSocket(), ready });
    game.getState().joinRoom('MANGO', 'Ada');
    expect(game.getState().status).toBe('connecting');
    expect(FakeSocket.all).toHaveLength(0);
    game.getState().leave();
    done();
    await ready;
    await Promise.resolve();
    expect(FakeSocket.all).toHaveLength(0);
    game.getState().joinRoom('MANGO', 'Ada');
    expect(FakeSocket.all).toHaveLength(1);
  });
});

describe('the same seat in two tabs', () => {
  it('can be taken back at once', () => {
    const { now } = started();
    FakeSocket.last.get({ type: 'error', code: 'not_in_room' });
    FakeSocket.last.onclose!({ code: 4000 });
    expect(now().blocked).toBe('replaced');
    now().resumeRoom('MANGO', 'k');
    FakeSocket.last.onopen!();
    FakeSocket.last.get({ type: 'joined', room, you: 0, key: 'k' });
    vi.advanceTimersByTime(3000);
    expect(now()).toMatchObject({ blocked: null, status: 'open' });
  });
});

describe('sprint 2', () => {
  it('keeps the blitz clock, and knows the last round', () => {
    const { now } = started();
    FakeSocket.last.get(update(2, roll(0), {}, null, 90_000));
    expect(now().gameEnds).toBe(clock + 90_000);
    FakeSocket.last.get(update(3, [{ type: 'time_up' }], {}, null, 0));
    expect(now().lastRound).toBe(true);
  });

  it('keeps every update of the game for the share picture, and starts anew with the next one', () => {
    const { now } = started();
    FakeSocket.last.get(update(2));
    FakeSocket.last.get(update(3, [], { phase: 'over' }));
    expect(now().log.map((x) => x.seq)).toEqual([1, 2, 3]);
    FakeSocket.last.get(update(4, [], { phase: 'placing' }));
    expect(now().log.map((x) => x.seq)).toEqual([4]);
  });

  it('takes a new seat in the lobby and leaves an open chat alone', () => {
    const { now } = started();
    now().openChat(true);
    FakeSocket.last.get({ type: 'joined', room: { ...room, started: false }, you: 2, key: 'k' });
    FakeSocket.last.get({ type: 'chat_log', lines: [{ id: 4, seat: 2, name: 'Ada', text: 'hi' }] });
    expect(now()).toMatchObject({ you: 2, chatOpen: true, readUpTo: 4, status: 'open' });
  });

  it('says when the server knows more than this page', () => {
    const { now } = started();
    expect(now().outdated).toBe(false);
    FakeSocket.last.get(update(2, [{ type: 'teleported', seat: 0 } as unknown as GameEvent]));
    expect(now().outdated).toBe(true);
  });

  it('asks again for the daily run by itself, because it is the same run', () => {
    const game = createGameStore({ makeSocket: () => new FakeSocket(), now: () => clock });
    game.getState().playDaily('Ada');
    FakeSocket.last.onopen!();
    FakeSocket.last.onclose!();
    vi.advanceTimersByTime(1_000);
    FakeSocket.last.onopen!();
    expect(FakeSocket.last.sent[0]).toEqual({ type: 'daily', name: 'Ada' });
  });
});
