// Finished games for the demo page and the tests, one per kind of ending.
import type { GameEvent, GameView, Options, RoomInfo, Seat, TrapKind } from '../../net/protocol';
import type { GameLog } from '../moment';

type Tokens = Record<Seat, [number, number]>;
export interface Ending { room: RoomInfo; view: GameView; you: Seat | null; log: GameLog }
interface Plan { names: string[]; tokens: Tokens; ranking: Seat[]; winners?: Seat[]; you?: Seat | null; options?: Partial<Options>; steps?: { events: GameEvent[]; tokens?: Tokens }[]; bots?: Seat[] }

export function ending({ names, tokens, ranking, winners = ranking.slice(0, 1), you = 0, options, steps = [], bots = [] }: Plan): Ending {
  const all: Options = { length: 'normal', teams: false, traps: 'classic', ...options };
  const viewOf = (at: Tokens, phase: GameView['phase']): GameView => ({
    phase, layout: { ladders: [], snakes: [], safe: [], placeable: [] }, markers: [], turn: 0, dice: null, legal: [], rolls_used: 0,
    seats: names.map((_, seat) => ({ seat, placed: true, tokens: at[seat] ?? [-1, -1] })),
    ranking: phase === 'over' ? ranking : [], winners: phase === 'over' ? winners : [], options: all, frozen: [], rolls_total: 40,
  });
  const view = viewOf(tokens, 'over');
  return {
    view, you,
    log: [...steps.map((s) => ({ events: s.events, view: viewOf(s.tokens ?? tokens, 'rolling') })), { events: [], view }],
    room: {
      code: 'ABCDE', mode: you === null ? 'local' : 'online', host: 0, started: true, options: all, daily: null,
      players: names.map((name, seat) => ({ seat, name, kind: bots.includes(seat) ? 'bot' : 'human', level: bots.includes(seat) ? 'easy' : null, connected: true, autopilot: false, wants_rematch: false, wins: 0 })),
    },
  };
}

export const trap = (owner: Seat, victim: Seat, kind: TrapKind, to: number): GameEvent[] => [
  { type: 'moved', seat: victim, token: 0, die: 0, from: to - 4, to },
  { type: 'trapped', seat: victim, token: 0, cell: 20, owner, kind },
];
export const fake = (seat: Seat, owner: Seat, to: number): GameEvent[] => [
  { type: 'moved', seat, token: 0, die: 0, from: to - 3, to },
  { type: 'bluffed', seat, token: 0, cell: 20, owner },
];

const TWO: Tokens = { 0: [56, 56], 1: [56, 31] };
const THREE: Tokens = { ...TWO, 2: [40, 3] };
const FOUR = ['Kit', 'Mia', 'Rob', 'Ada'];
export const ENDINGS: Record<string, Ending> = {
  trap: ending({ names: ['Ada', 'Rob'], tokens: TWO, ranking: [0, 1], steps: [{ events: trap(0, 1, 'home', 49) }] }),
  freeze: ending({ names: ['Kit', 'Mia', 'Rob'], you: 2, tokens: THREE, ranking: [0, 2, 1], options: { traps: 'mixed' }, steps: [{ events: trap(2, 0, 'freeze', 20) }] }),
  swap: ending({ names: FOUR, you: 1, tokens: { 0: [20, 30], 1: [56, 56], 2: [5, 56], 3: [12, -1] }, ranking: [1, 2, 0, 3], options: { traps: 'mixed' }, steps: [{ events: trap(1, 3, 'swap', 38) }] }),
  steal: ending({ names: FOUR, you: 3, tokens: { 0: [20, 30], 1: [2, 56], 2: [5, 56], 3: [56, 56] }, ranking: [3, 2, 1, 0], options: { traps: 'mixed' }, steps: [{ events: trap(3, 2, 'steal', 30) }] }),
  fell: ending({ names: ['Ada', 'Milo'], bots: [1], tokens: { 0: [56, 12], 1: [56, 56] }, ranking: [1, 0], steps: [{ events: trap(1, 0, 'home', 55) }] }),
  bluff: ending({ names: ['Ada', 'Rob', 'Mia'], tokens: THREE, ranking: [0, 1, 2], steps: [{ events: fake(0, 2, 41) }, { events: fake(0, 1, 12) }] }),
  comeback: ending({ names: ['Ada', 'Rob', 'Mia', 'Kit'], you: 1, tokens: { 0: [56, 50], 1: [56, 56], 2: [30, 2], 3: [9, 9] }, ranking: [1, 0, 2, 3], steps: [{ events: [], tokens: { 0: [50, 20], 1: [18, -1], 2: [1, 1], 3: [0, 0] } }] }),
  team: ending({ names: ['Ada', 'Rob', 'Mia', 'Kit'], tokens: { 0: [56, 56], 1: [30, 2], 2: [56, 9], 3: [56, 9] }, ranking: [0, 2, 3, 1], winners: [0, 2], options: { teams: true } }),
  win: ending({ names: ['Ada', 'Rob'], tokens: TWO, ranking: [0, 1], options: { length: 'blitz' } }),
  lose: ending({ names: ['Ada', 'Rob'], you: 1, tokens: TWO, ranking: [0, 1] }),
  local: ending({ names: ['Grandma', 'Leo', 'Uncle Bob'], you: null, tokens: { ...TWO, 2: [4, 4] }, ranking: [0, 1, 2], steps: [{ events: trap(2, 1, 'home', 47) }] }),
  names: ending({ names: ['Maximiliana-Josephine the Great', '👨‍👩‍👧‍👦🦊🔥🎲✨💥🎯🧨', 'WWWWWWWWWWWWWWWW', 'سارة'], tokens: { 0: [56, 56], 1: [30, 2], 2: [56, 9], 3: [56, 9] }, ranking: [0, 2, 3, 1], steps: [{ events: trap(0, 1, 'home', 22) }] }),
  wide: ending({ names: ['WWWWWWWWWWWWWWWW', 'مریم'], you: 1, tokens: { 0: [56, 56], 1: [30, 2] }, ranking: [0, 1], steps: [{ events: trap(0, 1, 'home', 22) }] }),
};
