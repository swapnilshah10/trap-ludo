// Turns a batch of events into timed steps. Pure: every step carries the full
// state to show, so the animation is decoration and can be cut at any point.
import type { GameEvent, GameView, MarkerView, Seat, TrapKind } from '../net/protocol';
import { HOME, YARD, progressAt } from './geometry';

export interface Shown {
  tokens: Record<Seat, [number, number]>;
  markers: MarkerView[];
  frozen: Seat[];
  turn: Seat;
}

export type Cue =
  | { kind: 'roll'; seat: Seat }
  | { kind: 'pause' }
  | { kind: 'plant' }
  | { kind: 'hop'; seat: Seat; token: number; from: number; to: number }
  | { kind: 'slide'; seat: Seat; token: number; slide: 'snake' | 'ladder'; from: number; to: number }
  | { kind: 'bluff'; seat: Seat; token: number; cell: number; owner: Seat; quick: boolean }
  | { kind: 'trap'; type: TrapKind; phase: 'open' | 'laugh' | 'fly'; seat: Seat; token: number; cell: number; owners: Seat[] }
  | { kind: 'swap'; seat: Seat; token: number; from: number; to: number; owner: Seat; ownerToken: number; ownerFrom: number; ownerTo: number }
  | { kind: 'loot'; seat: Seat; by: Seat }
  | { kind: 'skip'; seat: Seat }
  | { kind: 'time' }
  | { kind: 'capture'; seat: Seat; token: number; cell: number; by: Seat }
  | { kind: 'vanish'; ids: number[] }
  | { kind: 'home'; seat: Seat; token: number }
  | { kind: 'win'; seats: Seat[] };

export interface Step {
  ms: number;
  shown: Shown;
  cue: Cue;
  scene: number | null; // steps of one scene are skipped together by a tap
}

export const CELL_MS = 110;
// Every kind takes 1.6 s in all. A swap and a steal keep the last part of it for
// what happens on the board: the tokens change places, the dice change hands.
export const TRAP_MS: Record<TrapKind, { open: number; laugh: number; fly: number; after: number }> = {
  home: { open: 450, laugh: 700, fly: 450, after: 0 },
  freeze: { open: 450, laugh: 850, fly: 300, after: 0 },
  swap: { open: 300, laugh: 550, fly: 200, after: 550 },
  steal: { open: 300, laugh: 600, fly: 200, after: 500 },
};

export function shownOf(view: GameView): Shown {
  const tokens: Shown['tokens'] = {};
  for (const s of view.seats) tokens[s.seat] = [s.tokens[0], s.tokens[1]];
  return { tokens, markers: view.markers, frozen: view.frozen, turn: view.turn };
}

const put = (shown: Shown, seat: Seat, token: number, progress: number): Shown => {
  const pair: [number, number] = [...(shown.tokens[seat] ?? [YARD, YARD])];
  pair[token] = progress;
  return { ...shown, tokens: { ...shown.tokens, [seat]: pair } };
};

/** Puts tokens where the events say they were, in case `from` is already newer. */
export function startOf(from: Shown, events: readonly GameEvent[]): Shown {
  let out = from;
  const seen = new Set<string>();
  const first = (seat: Seat, token: number, progress: number) => {
    const key = `${seat}-${token}`;
    if (seen.has(key)) return;
    seen.add(key);
    out = put(out, seat, token, progress);
  };
  for (const e of events) {
    if (e.type === 'moved' || e.type === 'slid') first(e.seat, e.token, e.from);
    else if (e.type === 'swapped') {
      first(e.seat, e.token, e.from);
      first(e.owner, e.owner_token, e.owner_from);
    } else if (e.type === 'captured' || e.type === 'trapped') first(e.seat, e.token, progressAt(e.seat, e.cell));
  }
  return out;
}

export function planBatch(events: readonly GameEvent[], from: Shown, view: GameView, reduced = false): Step[] {
  const steps: Step[] = [];
  let shown = startOf(from, events);
  let scene = 0;
  const add = (ms: number, cue: Cue, inScene: number | null = null) =>
    steps.push({ ms, shown, cue, scene: inScene });

  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    switch (e.type) {
      case 'rolled':
        add(620, { kind: 'roll', seat: e.seat });
        break;
      case 'no_move':
        add(650, { kind: 'pause' });
        break;
      case 'placement_done':
        shown = { ...shown, markers: view.markers };
        add(reduced ? 200 : 600, { kind: 'plant' });
        break;
      case 'moved': {
        const { seat, token } = e;
        if (reduced || e.from <= YARD || e.to <= e.from) {
          shown = put(shown, seat, token, e.to);
          add(reduced ? 280 : 260, { kind: 'hop', seat, token, from: e.from, to: e.to });
          break;
        }
        for (let p = e.from; p < e.to; p++) {
          shown = put(shown, seat, token, p + 1);
          add(CELL_MS, { kind: 'hop', seat, token, from: p, to: p + 1 });
        }
        break;
      }
      case 'slid':
        shown = put(shown, e.seat, e.token, e.to);
        add(reduced ? 280 : e.kind === 'snake' ? 780 : 680,
          { kind: 'slide', seat: e.seat, token: e.token, slide: e.kind, from: e.from, to: e.to });
        break;
      case 'bluffed': {
        // A bluff on the same cell as a real trap only gets a short beat.
        const next = events.slice(i + 1).find((n) => n.type !== 'bluffed');
        const quick = next?.type === 'trapped' || events[i + 1]?.type === 'bluffed';
        add(quick ? 260 : 820,
          { kind: 'bluff', seat: e.seat, token: e.token, cell: e.cell, owner: e.owner, quick });
        break;
      }
      case 'trapped': {
        const { seat, token, cell } = e;
        const owners = [e.owner];
        for (let n = events[i + 1]; n?.type === 'trapped' && n.seat === seat && n.token === token; n = events[i + 1]) {
          owners.push(n.owner);
          i++;
        }
        scene++;
        const ms = TRAP_MS[e.kind];
        const cue = { kind: 'trap', type: e.kind, seat, token, cell, owners } as const;
        add(ms.open, { ...cue, phase: 'open' }, scene);
        add(ms.laugh, { ...cue, phase: 'laugh' }, scene);
        if (e.kind === 'home') shown = put(shown, seat, token, YARD);
        if (e.kind === 'freeze') shown = { ...shown, frozen: [...shown.frozen, seat] };
        add(ms.fly, { ...cue, phase: 'fly' }, scene);
        break;
      }
      case 'markers_removed': {
        const ids = e.ids;
        add(reduced ? 80 : 220, { kind: 'vanish', ids });
        shown = { ...shown, markers: shown.markers.filter((m) => !ids.includes(m.id)) };
        break;
      }
      case 'swapped':
        shown = put(put(shown, e.seat, e.token, e.to), e.owner, e.owner_token, e.owner_to);
        add(reduced ? 300 : TRAP_MS.swap.after, {
          kind: 'swap', seat: e.seat, token: e.token, from: e.from, to: e.to,
          owner: e.owner, ownerToken: e.owner_token, ownerFrom: e.owner_from, ownerTo: e.owner_to,
        });
        break;
      case 'stolen':
        add(TRAP_MS.steal.after, { kind: 'loot', seat: e.seat, by: e.by });
        break;
      case 'skipped': {
        const { seat } = e;
        shown = { ...shown, frozen: shown.frozen.filter((s) => s !== seat) };
        add(800, { kind: 'skip', seat });
        break;
      }
      case 'time_up':
        add(700, { kind: 'time' });
        break;
      case 'captured':
        shown = put(shown, e.seat, e.token, YARD);
        add(reduced ? 300 : 520, { kind: 'capture', seat: e.seat, token: e.token, cell: e.cell, by: e.by });
        break;
      case 'reached_home':
        shown = put(shown, e.seat, e.token, HOME);
        add(620, { kind: 'home', seat: e.seat, token: e.token });
        break;
      case 'won':
        add(1300, { kind: 'win', seats: e.seats });
        break;
      case 'turn':
        shown = { ...shown, turn: e.seat };
        break;
      case 'placed':
      case 'bonus':
        break; // shown by the screens
    }
  }
  return steps;
}
