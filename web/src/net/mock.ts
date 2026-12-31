// Dev only (?mock=1): a small stand-in for the server, so the screens can be
// built without it. It follows docs/RULES.md closely enough to look right.
// Never imported in a production build; see game.ts.
import type { SocketLike } from './client';
import type { ClientMsg, GameEvent, GameView, Layout, Move, Player, RoomInfo, Seat, ServerMsg } from './protocol';

const SIDES = [0, 13, 26, 39];
const LAYOUT: Layout = {
  ladders: SIDES.flatMap((s) => [[s + 1, s + 7], [s + 2, s + 11]] as [number, number][]),
  snakes: SIDES.flatMap((s) => [[s + 12, s + 3], [s + 10, s + 4]] as [number, number][]),
  safe: SIDES.flatMap((s) => [s, s + 8]),
  placeable: SIDES.flatMap((s) => [3, 4, 5, 6, 7, 9, 11].map((o) => s + o)),
};
const SEATS: Record<number, Seat[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const HOME = 56;

interface Marker { id: number; owner: Seat; cell: number; real: boolean }

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!;
const cellOf = (seat: Seat, p: number) => (p < 0 || p > 50 ? null : (13 * seat + p) % 52);

export function makeMockSocket(): SocketLike {
  const query = new URLSearchParams(location.search);
  const fast = query.has('fast');
  let room: RoomInfo;
  let you: Seat | null = 0;
  let seq = 0;
  let phase: GameView['phase'] = 'placing';
  let tokens: Record<Seat, [number, number]> = {};
  let markers: Marker[] = [];
  let placed = new Set<Seat>();
  let turn: Seat = 0;
  let dice: [number, number] | null = null;
  let rolls = 0;
  let ranking: Seat[] = [];
  let closed = false;

  const socket: SocketLike = {
    onopen: null, onmessage: null, onclose: null,
    send: (text) => { setTimeout(() => !closed && handle(JSON.parse(text) as ClientMsg), 30); },
    close: () => { closed = true; },
  };
  const emit = (msg: ServerMsg) => setTimeout(() => socket.onmessage?.({ data: JSON.stringify(msg) }), 0);
  setTimeout(() => socket.onopen?.(), 80);

  const seats = () => room.players.map((p) => p.seat);
  const player = (seat: Seat) => room.players.find((p) => p.seat === seat)!;

  function legal(): Move[] {
    if (phase !== 'moving' || !dice) return [];
    const moves: Move[] = [];
    const options = dice[0] === dice[1] ? [0] : [0, 1];
    for (const token of [0, 1]) for (const die of options) if (target(turn, token, dice[die]!) !== null) moves.push({ token, die });
    return moves;
  }
  function target(seat: Seat, token: number, pips: number): number | null {
    const at = tokens[seat]![token]!;
    if (at === -1) return pips === 1 || pips === 6 ? 0 : null;
    return at === HOME || at + pips > HOME ? null : at + pips;
  }

  function view(): GameView {
    return {
      phase, layout: LAYOUT, turn, dice, legal: legal(), rolls_used: rolls, ranking,
      seats: seats().map((seat) => ({ seat, placed: placed.has(seat), tokens: [...tokens[seat]!] })),
      markers: markers
        .filter((m) => phase !== 'placing' || m.owner === you)
        .map((m) => ({ ...m, real: m.owner === you ? m.real : null })),
    };
  }
  function update(events: GameEvent[]) {
    const ms_left = phase === 'over' || room.mode === 'local' ? null : phase === 'placing' ? 60_000 : 20_000;
    emit({ type: 'update', seq: ++seq, events, view: view(), ms_left });
  }

  // Bots, and the friend who joins the mock room.
  const playsAlone = (p: Player) => p.kind === 'bot' || (room.mode === 'online' && p.seat !== you);

  function begin(first: Seat) {
    room.started = true;
    room.players.forEach((p) => {
      p.wants_rematch = false;
      if (p.kind === 'open') Object.assign(p, { kind: 'bot', level: 'medium', name: `Bot ${p.seat + 1}` });
    });
    const near = query.has('end'); // ?end: everyone is one good roll from home
    tokens = Object.fromEntries(seats().map((s) => [s, near ? [HOME, 50] : [0, -1]]));
    markers = []; placed = new Set(); phase = 'placing'; turn = first; dice = null; rolls = 0; ranking = [];
    emit({ type: 'room', room });
    update([]);
    room.players.filter(playsAlone).forEach((p, i) =>
      setTimeout(() => place(p.seat, [...LAYOUT.placeable].sort(() => Math.random() - 0.5).slice(0, 3), 0), fast ? 100 : 700 * (i + 1)));
  }
  function place(seat: Seat, cells: number[], real: number) {
    placed.add(seat);
    markers.push(...cells.map((cell, i) => ({ id: seat * 3 + i, owner: seat, cell, real: i === real })));
    const events: GameEvent[] = [{ type: 'placed', seat }];
    if (placed.size === seats().length) {
      phase = 'rolling';
      events.push({ type: 'placement_done' }, { type: 'turn', seat: turn });
    }
    update(events);
    botTurn();
  }
  function next(events: GameEvent[]) {
    const all = seats();
    turn = all[(all.indexOf(turn) + 1) % all.length]!;
    phase = 'rolling'; dice = null; rolls = 0;
    events.push({ type: 'turn', seat: turn });
  }
  function roll() {
    const near = query.has('end');
    dice = near ? [6, 6] : [pick([1, 2, 3, 4, 5, 6]), pick([1, 2, 3, 4, 5, 6])];
    rolls += 1; phase = 'moving';
    const events: GameEvent[] = [{ type: 'rolled', seat: turn, dice }];
    if (legal().length === 0) { events.push({ type: 'no_move', seat: turn }); next(events); }
    update(events);
    botTurn();
  }
  function play({ token, die }: Move) {
    const seat = turn;
    const pips = dice![die]!;
    const from = tokens[seat]![token]!;
    let to = target(seat, token, pips)!;
    const events: GameEvent[] = [{ type: 'moved', seat, token, die, from, to }];
    let bonus: 'six' | 'capture' | 'home' | 'trapped' | null = pips === 6 ? 'six' : null;
    const slide = [...LAYOUT.snakes, ...LAYOUT.ladders].find(([a]) => a === cellOf(seat, to));
    if (slide) {
      const end = to + slide[1] - slide[0];
      events.push({ type: 'slid', seat, token, kind: end < to ? 'snake' : 'ladder', from: to, to: end });
      to = end;
    }
    const cell = cellOf(seat, to);
    tokens[seat]![token] = to;
    const hit = markers.filter((m) => m.cell === cell && m.owner !== seat);
    const real = hit.filter((m) => m.real);
    if (cell !== null && hit.length > 0) {
      for (const m of real.length > 0 ? real : hit) events.push({ type: real.length > 0 ? 'trapped' : 'bluffed', seat, token, cell, owner: m.owner });
      const gone = markers.filter((m) => hit.includes(m) || real.some((r) => r.owner === m.owner));
      events.push({ type: 'markers_removed', ids: gone.map((m) => m.id) });
      markers = markers.filter((m) => !gone.includes(m));
    }
    if (real.length > 0) { tokens[seat]![token] = -1; bonus = 'trapped'; }
    else if (cell !== null && !LAYOUT.safe.includes(cell)) {
      for (const other of seats()) if (other !== seat) tokens[other]!.forEach((p, i) => {
        if (cellOf(other, p) !== cell) return;
        tokens[other]![i] = -1; bonus = 'capture';
        events.push({ type: 'captured', by: seat, seat: other, token: i, cell });
      });
    }
    if (to === HOME) { events.push({ type: 'reached_home', seat, token }); bonus = 'home'; }
    dice = null;
    if (tokens[seat]!.every((p) => p === HOME)) {
      phase = 'over';
      const total = (s: Seat) => tokens[s]![0] + tokens[s]![1];
      ranking = seats().sort((a, b) => total(b) - total(a));
      events.push({ type: 'won', seat });
      player(seat).wins += 1;
      emit({ type: 'room', room });
    } else if (bonus && rolls < 3) {
      phase = 'rolling';
      events.push({ type: 'bonus', seat, reason: bonus });
    } else next(events);
    update(events);
    botTurn();
  }
  function botTurn() {
    if ((phase !== 'rolling' && phase !== 'moving') || !playsAlone(player(turn))) return;
    const at = seq;
    setTimeout(() => {
      if (seq !== at || closed) return;
      if (phase === 'rolling') roll(); else play(pick(legal()));
    }, fast ? 60 : 900);
  }

  let lines = 0;
  const say = (seat: Seat, text: string) => emit({ type: 'chat', line: { id: ++lines, seat, name: player(seat).name, text } });
  function enter() {
    emit({ type: 'joined', room, you, key: 'mock-key' });
    if (room.mode === 'online') emit({ type: 'chat_log', lines: [] });
  }
  function handle(msg: ClientMsg) {
    switch (msg.type) {
      case 'create': {
        const bots = [...msg.bots];
        const all = SEATS[msg.players]!;
        const people = msg.players - bots.length;
        const players = all.map((seat, i): Player => {
          const isBot = i >= people;
          const name = isBot ? ['Bunty', 'Chutki', 'Pinky'][i - people]! : msg.mode === 'local' ? msg.names?.[i] ?? 'Player' : i === 0 ? msg.name : '';
          return {
            seat, name, kind: isBot ? 'bot' : name ? 'human' : 'open', level: isBot ? bots[i - people]! : null,
            connected: true, autopilot: false, wants_rematch: false, wins: 0,
          };
        });
        room = { code: 'MANGO', mode: msg.mode, host: 0, started: false, players };
        you = msg.mode === 'local' ? null : 0;
        enter();
        const open = players.find((p) => p.kind === 'open');
        if (open) setTimeout(() => { Object.assign(open, { kind: 'human', name: 'Ravi' }); emit({ type: 'room', room }); }, 1500);
        break;
      }
      case 'join': {
        if (msg.code !== 'MANGO') {
          emit({ type: 'error', code: msg.code === 'FULLL' ? 'room_full' : msg.code === 'BEGUN' ? 'already_started' : 'room_not_found' });
          break;
        }
        const base = { level: null, connected: true, autopilot: false, wants_rematch: false, wins: 0 };
        room = {
          code: 'MANGO', mode: 'online', host: 0, started: false,
          players: [
            { seat: 0, name: 'Asha', kind: 'human', ...base }, { seat: 1, name: msg.name, kind: 'human', ...base },
            { seat: 2, name: '', kind: 'open', ...base },
          ],
        };
        you = 1;
        enter();
        break;
      }
      case 'resume': emit({ type: 'error', code: 'room_not_found' }); break;
      case 'start': begin(0); break;
      case 'place': place(msg.seat ?? you ?? 0, msg.cells, msg.real); break;
      case 'roll': roll(); break;
      case 'move': play({ token: msg.token, die: msg.die }); break;
      case 'react': emit({ type: 'reaction', seat: you ?? 0, reaction: msg.reaction }); break;
      case 'chat': {
        say(you ?? 0, msg.text);
        const friend = room.players.find((p) => p.kind === 'human' && p.seat !== you);
        if (friend) setTimeout(() => say(friend.seat, pick(['Nice trap!', 'Hurry up! ⏳', 'That one is a fake, trust me 😏'])), 900);
        break;
      }
      case 'rematch':
        room.players.forEach((p) => { p.wants_rematch = p.kind === 'human' && (room.mode === 'local' || p.seat === you); });
        emit({ type: 'room', room });
        setTimeout(() => begin(seats()[1]!), fast ? 3000 : 1200);
        break;
      case 'leave': emit({ type: 'left' }); break;
      case 'ping': emit({ type: 'pong' }); break;
    }
  }
  return socket;
}
