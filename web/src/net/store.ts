// Client state. The server sends updates faster than the board can animate
// them, so they wait in a queue and the board gets one batch at a time.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { EventBatch } from '../board/contract';
import { Client, type ConnStatus, type Hello, type SocketLike, type Trouble } from './client';
import { CHAT_KEEP, type ChatLine, type ClientMsg, type ErrorCode, type GameEvent, type GameView, type Reaction, type RoomInfo, type Seat, type ServerMsg } from './protocol';
import { roomKeys, savedMutes, savedSettings, type Settings } from './storage';
import { addEvents, emptyTally, type Tally } from './tally';

// The last three are ours: the line dropped while we asked for a room, the seat
// was opened in another tab, or the server closed the room.
export type Problem = ErrorCode | 'connection_lost' | 'replaced' | 'room_closed';
export interface Sticker { id: number; seat: Seat; reaction: Reaction }

export interface Roll { seat: Seat; die: number; id: number } // id: differs from roll to roll

export interface GameState {
  status: ConnStatus;
  failedTries: number;
  trouble: Trouble | null; // why we are not connected
  held: boolean; // the player is being asked something: nothing moves
  room: RoomInfo | null;
  you: Seat | null;
  key: string | null;

  shown: GameView | null; // what the board shows when nothing animates
  latest: GameView | null; // newest state from the server
  batch: EventBatch | null; // being animated now
  queue: EventBatch[]; // waiting behind it
  lastDone: EventBatch | null; // last batch the board finished
  roll: Roll | null; // last roll the board has started to show
  seq: number | null; // newest update received
  deadline: number | null; // local clock time at which the current step ends
  gameEnds: number | null; // blitz: local clock time at which the last round begins
  lastRound: boolean; // blitz: the clock has run out
  gameNo: number; // rises with every new game in this room
  tally: Tally;
  log: EventBatch[]; // every update of this game that we have received

  acting: boolean; // an action was sent and its answer is not here yet
  notice: { id: number; code: Problem } | null; // small problem, game goes on
  blocked: Problem | null; // we could not get into the room
  outdated: boolean; // the server sent something that this version does not know
  stickers: Sticker[];

  chat: ChatLine[]; // oldest first
  chatOpen: boolean;
  readUpTo: number | null; // id of the last line the player has seen
  bubbles: ChatLine[]; // new lines shown on the table for a moment
  muted: Seat[];
  settings: Settings;

  createRoom(msg: Extract<ClientMsg, { type: 'create' }>, autoStart: boolean): void;
  playDaily(name: string): void;
  joinRoom(code: string, name: string): void;
  resumeRoom(code: string, key: string): void;
  act(msg: ClientMsg): void;
  hold(on: boolean): void;
  leave(): void;
  batchDone(seq: number): void;
  takeOver(): void; // end the autopilot of our own seat
  dropSticker(id: number): void;
  openChat(open: boolean): void;
  dropBubble(id: number): void;
  toggleMute(seat: Seat): void;
  change(settings: Partial<Settings>): void;
  clearNotice(): void;
  clearBlocked(): void;
  wake(): void;
}

// Errors that answer create, join or resume.
const BLOCKING: ReadonlySet<Problem> = new Set<Problem>([
  'room_not_found', 'room_full', 'already_started', 'server_full', 'bad_key', 'not_in_room', 'connection_lost', 'already_played', 'daily_off',
]);
const EVENTS: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>([
  'placed', 'placement_done', 'turn', 'rolled', 'no_move', 'moved', 'slid', 'trapped', 'swapped', 'skipped',
  'stolen', 'time_up', 'captured', 'reached_home', 'bonus', 'finished', 'won',
]);
// Actions whose answer we wait for, one at a time.
const ANSWERED: ReadonlySet<ClientMsg['type']> = new Set(['place', 'roll', 'move', 'start', 'swap_seats']);

const NO_ROOM = {
  room: null, you: null, key: null, shown: null, latest: null, batch: null, queue: [], lastDone: null, roll: null,
  seq: null, deadline: null, gameEnds: null, lastRound: false, gameNo: 0, tally: emptyTally(), log: [], acting: false, notice: null, stickers: [],
  chat: [], chatOpen: false, readUpTo: null, bubbles: [], muted: [], held: false,
} satisfies Partial<GameState>;

export interface StoreDeps { makeSocket: (hello: Hello | null, failedTries: number) => SocketLike; now?: () => number; ready?: Promise<unknown> }

export function createGameStore({ makeSocket, now = Date.now, ready }: StoreDeps): UseBoundStore<StoreApi<GameState>> {
  let autoStart = false;
  // True from `joined` until the next update: that update is a snapshot.
  let expectSnapshot = true;
  let ignoreRefusal = false;
  let nextId = 1;
  // The room we are trying to enter, so that a dead key can be dropped.
  let target: string | null = null;

  return create<GameState>()((set, get) => {
    let seatLost: ReturnType<typeof setTimeout> | undefined; // see fail()
    const client = new Client(makeSocket, {
      onStatus: (status, failedTries, trouble) => set(status === 'open' ? { status, failedTries, trouble: null } : { status, failedTries, acting: false, ...(trouble ? { trouble } : {}) }),
      onMessage: receive,
      onHelloLost: () => set({ blocked: 'connection_lost' }),
      onReplaced: () => { clearTimeout(seatLost); set({ ...NO_ROOM, blocked: 'replaced' }); },
      resume: (): Hello | null => {
        const { room, key } = get();
        return room && key ? { type: 'resume', code: room.code, key } : null;
      },
    }, ready);

    function enter(hello: Hello, start = false): void {
      clearTimeout(seatLost);
      autoStart = start;
      expectSnapshot = true;
      target = 'code' in hello ? hello.code : null;
      set({ ...NO_ROOM, blocked: null });
      client.connect(hello);
    }

    function receive(msg: ServerMsg): void {
      switch (msg.type) {
        case 'joined':
          expectSnapshot = true;
          target = msg.room.code;
          roomKeys.save(msg.room.code, msg.key);
          // In the lobby this also comes when we got another seat.
          set({ room: msg.room, you: msg.you, key: msg.key, blocked: null, acting: false, muted: stillMuted(savedMutes.get(msg.room.code), msg.room) });
          if (autoStart && !msg.room.started) client.send({ type: 'start' });
          autoStart = false;
          break;
        case 'room': {
          const muted = stillMuted(get().muted, msg.room);
          // A swap of seats in the lobby is answered with this.
          set(msg.room.started ? { room: msg.room, muted } : { room: msg.room, muted, acting: false });
          break;
        }
        case 'update':
          update(msg);
          break;
        case 'chat_log': {
          const newest = msg.lines.at(-1)?.id ?? -1;
          set((s) => ({ chat: msg.lines, readUpTo: s.chatOpen ? newest : s.readUpTo ?? newest }));
          break;
        }
        case 'chat': {
          const { chat, chatOpen, readUpTo, bubbles, muted, settings, you } = get();
          const { line } = msg;
          if (line.id <= (chat.at(-1)?.id ?? -1)) break; // came with the log already
          const seen = chatOpen || line.seat === you;
          const pop = !chatOpen && settings.pops && !muted.includes(line.seat);
          set({
            chat: [...chat, line].slice(-CHAT_KEEP),
            readUpTo: seen && unreadIn(get()) === 0 ? line.id : readUpTo ?? line.id - 1,
            bubbles: pop ? [...bubbles.filter((b) => b.seat !== line.seat), line] : bubbles,
          });
          break;
        }
        case 'reaction':
          if (get().muted.includes(msg.seat) || !get().settings.pops) break;
          set((s) => ({ stickers: [...s.stickers, { id: nextId++, seat: msg.seat, reaction: msg.reaction }] }));
          break;
        case 'left':
          // Our own leave() hangs up at once, so this one is the server's doing.
          forget();
          set({ blocked: 'room_closed' });
          break;
        case 'error':
          fail(msg.code);
          break;
        case 'pong':
          break;
        default:
          set({ outdated: true });
      }
    }

    // A mute is for a person, not for whoever sits there next.
    function stillMuted(muted: Seat[], next: RoomInfo): Seat[] {
      const nameAt = (r: RoomInfo, seat: Seat) => r.players.find((p) => p.seat === seat && p.kind === 'human')?.name;
      const { room } = get();
      if (room?.code !== next.code) return muted;
      const still = muted.filter((seat) => nameAt(room, seat) === nameAt(next, seat));
      if (still.length < muted.length) savedMutes.save(next.code, still);
      return still;
    }

    function update({ seq, events, view, ms_left, clock_ms }: Extract<ServerMsg, { type: 'update' }>): void {
      const s = get();
      const isNext = s.seq !== null && seq === s.seq + 1;
      if (!expectSnapshot && s.seq !== null && seq <= s.seq) return; // seen already
      const jump = expectSnapshot || !isNext;
      const missed =
        s.seq === null ? view.phase !== 'placing' : seq > s.seq + (expectSnapshot ? 0 : 1);
      expectSnapshot = false;
      ignoreRefusal = false;
      if (events.some((e) => !EVENTS.has(e.type))) set({ outdated: true });

      const newGame = s.latest === null || (s.latest.phase === 'over' && view.phase !== 'over');
      const tally = addEvents(newGame ? emptyTally() : s.tally, events);
      const common = {
        seq,
        latest: view,
        deadline: ms_left === null ? null : now() + ms_left,
        gameEnds: clock_ms == null ? null : now() + clock_ms,
        lastRound: clock_ms === 0,
        acting: false,
        gameNo: newGame ? s.gameNo + 1 : s.gameNo,
        tally: jump && missed ? { ...tally, partial: true } : tally,
        log: [...(newGame ? [] : s.log), { seq, events, view }],
      };
      if (jump) {
        const roll = view.die ? { seat: view.turn, die: view.die, id: seq } : null;
        set({ ...common, shown: view, batch: null, queue: [], lastDone: null, roll });
        return;
      }
      const batch: EventBatch = { seq, events, view };
      set(s.batch ? { ...common, queue: [...s.queue, batch] } : { ...common, batch, roll: rollIn(batch) ?? s.roll });
    }

    function fail(code: ErrorCode): void {
      const { room } = get();
      if (code === 'not_in_room' && room !== null) {
        // Usually a newer tab took the seat, and the close code that says so
        // comes right behind this. Only give up if it does not.
        seatLost = setTimeout(() => block(code), 1000);
        return;
      }
      if (BLOCKING.has(code) || room === null) {
        // After these two the seat is gone, so the saved key is of no use.
        const hadSeat = target !== null && roomKeys.get(target) !== null;
        if (target && (code === 'room_not_found' || code === 'bad_key')) roomKeys.drop(target);
        block(code === 'room_not_found' && hadSeat ? 'room_closed' : code);
      } else if (ignoreRefusal) {
        ignoreRefusal = false;
      } else {
        set({ acting: false, notice: { id: nextId++, code } });
      }
    }

    function block(code: Problem): void {
      client.stop();
      set({ ...NO_ROOM, blocked: code });
    }

    function forget(): void {
      clearTimeout(seatLost);
      if (target) roomKeys.drop(target);
      client.stop();
      set({ ...NO_ROOM, blocked: null });
    }

    return {
      ...NO_ROOM,
      status: 'idle',
      failedTries: 0,
      trouble: null,
      blocked: null,
      outdated: false,
      settings: savedSettings.get(),

      createRoom: (msg, start) => enter(msg, start),
      playDaily: (name) => enter({ type: 'daily', name }),
      joinRoom: (code, name) => enter({ type: 'join', code, name }),
      resumeRoom: (code, key) => enter({ type: 'resume', code, key }),
      act(msg) {
        if (ANSWERED.has(msg.type)) {
          if (get().acting) return;
          set({ acting: client.send(msg) });
        } else {
          client.send(msg);
        }
      },
      hold(on) {
        if (get().held === on || !get().room) return;
        set({ held: on });
        client.send({ type: 'hold', on });
      },
      leave() {
        client.send({ type: 'leave' });
        forget();
      },
      batchDone(seq) {
        const { batch, queue, roll } = get();
        if (batch?.seq !== seq) return; // from a batch we already jumped over
        const next = queue[0] ?? null;
        set({ shown: batch.view, lastDone: batch, batch: next, queue: queue.slice(1), roll: rollIn(next) ?? roll });
      },
      takeOver() {
        // The server ends the autopilot on any game message, even a refused one.
        ignoreRefusal = true;
        client.send({ type: 'roll' });
      },
      dropSticker: (id) => set((s) => ({ stickers: s.stickers.filter((x) => x.id !== id) })),
      openChat: (open) => set((s) => ({ chatOpen: open, bubbles: [], readUpTo: s.chat.at(-1)?.id ?? s.readUpTo })),
      dropBubble: (id) => set((s) => ({ bubbles: s.bubbles.filter((b) => b.id !== id) })),
      toggleMute(seat) {
        const { muted, room, bubbles, stickers } = get();
        const next = muted.includes(seat) ? muted.filter((m) => m !== seat) : [...muted, seat];
        if (room) savedMutes.save(room.code, next);
        set({ muted: next, bubbles: bubbles.filter((b) => !next.includes(b.seat)), stickers: stickers.filter((x) => !next.includes(x.seat)) });
      },
      change(part) {
        const settings = { ...get().settings, ...part };
        savedSettings.save(settings);
        set({ settings });
      },
      clearNotice: () => set({ notice: null }),
      clearBlocked: () => set({ blocked: null }),
      wake: () => client.wake(),
    };
  });
}

export const unreadIn = ({ chat, readUpTo, you, muted }: Pick<GameState, 'chat' | 'readUpTo' | 'you' | 'muted'>): number =>
  chat.filter((l) => l.id > (readUpTo ?? -1) && l.seat !== you && !muted.includes(l.seat)).length;

// `view.die` is gone as soon as the move is played or the turn passes, so the
// die on the table comes from the event.
function rollIn(batch: EventBatch | null): Roll | null {
  const e = batch?.events.find((x) => x.type === 'rolled');
  return e ? { seat: e.seat, die: e.die, id: batch!.seq } : null;
}

export function secondsLeft(deadline: number | null, now: number): number | null {
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}
