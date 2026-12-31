// Turns a batch of events into timed steps. Pure: every step carries the full
// state to show, so the animation is decoration and can be cut at any point.
import type { GameEvent, GameView, MarkerView, Seat } from '../net/protocol';
import { HOME, YARD, progressAt } from './geometry';

export interface Shown {
  tokens: Record<Seat, [number, number]>;
  markers: MarkerView[];
}

export type Cue =
  | { kind: 'roll'; seat: Seat }
  | { kind: 'pause' }
  | { kind: 'plant' }
  | { kind: 'hop'; seat: Seat; token: number; from: number; to: number }
  | { kind: 'slide'; seat: Seat; token: number; slide: 'snake' | 'ladder'; from: number; to: number }
  | { kind: 'bluff'; seat: Seat; token: number; cell: number; owner: Seat; quick: boolean }
  | { kind: 'trap'; phase: 'open' | 'laugh' | 'fly'; seat: Seat; token: number; cell: number; owners: Seat[] }
  | { kind: 'capture'; seat: Seat; token: number; cell: number; by: Seat }
  | { kind: 'vanish'; ids: number[] }
  | { kind: 'home'; seat: Seat; token: number }
  | { kind: 'win'; seat: Seat };

export interface Step {
  ms: number;
  shown: Shown;
  cue: Cue;
  scene: number | null; // steps of one scene are skipped together by a tap
}

export const CELL_MS = 110;
export const TRAP_MS = { open: 450, laugh: 700, fly: 450 } as const; // 1.6 s together

export function shownOf(view: GameView): Shown {
  const tokens: Shown['tokens'] = {};
  for (const s of view.seats) tokens[s.seat] = [s.tokens[0], s.tokens[1]];
  return { tokens, markers: view.markers };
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
    else if (e.type === 'captured' || e.type === 'trapped') first(e.seat, e.token, progressAt(e.seat, e.cell));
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
        const cue = { kind: 'trap', seat, token, cell, owners } as const;
        add(TRAP_MS.open, { ...cue, phase: 'open' }, scene);
        add(TRAP_MS.laugh, { ...cue, phase: 'laugh' }, scene);
        shown = put(shown, seat, token, YARD);
        add(TRAP_MS.fly, { ...cue, phase: 'fly' }, scene);
        break;
      }
      case 'markers_removed': {
        const ids = e.ids;
        add(reduced ? 80 : 220, { kind: 'vanish', ids });
        shown = { ...shown, markers: shown.markers.filter((m) => !ids.includes(m.id)) };
        break;
      }
      case 'captured':
        shown = put(shown, e.seat, e.token, YARD);
        add(reduced ? 300 : 520, { kind: 'capture', seat: e.seat, token: e.token, cell: e.cell, by: e.by });
        break;
      case 'reached_home':
        shown = put(shown, e.seat, e.token, HOME);
        add(620, { kind: 'home', seat: e.seat, token: e.token });
        break;
      case 'won':
        add(1300, { kind: 'win', seat: e.seat });
        break;
      case 'placed':
      case 'turn':
      case 'bonus':
        break; // shown by the screens
    }
  }
  return steps;
}
