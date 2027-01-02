// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameView } from '../../net/protocol';
import { useAutoPlay } from '../useAutoPlay';
import { autoStep, forcedMove, MOVE_MS, ROLL_MS } from './turn';

const view = (over: Partial<GameView> = {}): GameView => ({
  phase: 'rolling', turn: 0, die: null, legal: [], rolls_used: 0, rolls_total: 0, traps_each: 1, unsprung: [], ranking: [], winners: [], frozen: [],
  layout: { ladders: [], snakes: [], safe: [], placeable: [] },
  seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens: [4, 20, -1, -1] }],
  options: { length: 'normal', teams: false, traps: 'classic', pieces: 4 }, ...over,
});
const moving = (...tokens: number[]) => view({ phase: 'moving', die: 6, legal: tokens.map((token) => ({ token })) });

describe('what plays by itself', () => {
  it('rolls, and moves when there is no choice', () => {
    expect(autoStep(view(), true)).toEqual({ msg: { type: 'roll' }, ms: ROLL_MS });
    expect(autoStep(moving(1), false)).toEqual({ msg: { type: 'move', token: 1 }, ms: MOVE_MS });
    expect(forcedMove(moving(2, 3))).toEqual({ token: 2 }); // both in the yard
  });
  it('does not roll unless asked to', () => {
    expect(autoStep(view(), false)).toBeNull();
  });
  it('leaves a real choice to the player, and does nothing when the game is not running', () => {
    expect(autoStep(moving(0, 1), true)).toBeNull();
    expect(autoStep(moving(0, 2, 3), true)).toBeNull();
    for (const phase of ['placing', 'over'] as const) expect(autoStep(view({ phase }), true)).toBeNull();
  });
});

describe('useAutoPlay', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  const start = (v: GameView, ready = true, seat: number | null = null, autoRoll = true) => {
    const send = vi.fn();
    const hook = renderHook((p) => useAutoPlay(p.v, p.ready, p.autoRoll ?? autoRoll, seat, send), { initialProps: { v, ready } as { v: GameView; ready: boolean; autoRoll?: boolean } });
    return { send, ...hook };
  };

  it('sends once per view, even if the server refuses and it becomes ready again', () => {
    const v = view();
    const { send, rerender } = start(v);
    vi.advanceTimersByTime(ROLL_MS - 1);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledWith({ type: 'roll' });
    rerender({ v, ready: false }); // waiting for the answer
    rerender({ v, ready: true }); // an error came instead
    vi.advanceTimersByTime(10_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('waits while it may not act, and goes on with the next view', () => {
    const v = view();
    const { send, rerender } = start(v, false, 2);
    vi.advanceTimersByTime(10_000);
    expect(send).not.toHaveBeenCalled();
    rerender({ v, ready: true });
    vi.advanceTimersByTime(ROLL_MS);
    rerender({ v: moving(1), ready: true });
    vi.advanceTimersByTime(MOVE_MS);
    rerender({ v: view(), ready: true }); // after a reconnect: a new view
    vi.advanceTimersByTime(ROLL_MS);
    expect(send.mock.calls).toEqual([[{ type: 'roll', seat: 2 }], [{ type: 'move', token: 1, seat: 2 }], [{ type: 'roll', seat: 2 }]]);
  });

  it('rolls at once when auto roll is turned on during the turn', () => {
    const v = view();
    const { send, rerender } = start(v, true, null, false);
    vi.advanceTimersByTime(10_000);
    expect(send).not.toHaveBeenCalled();
    rerender({ v, ready: true, autoRoll: true });
    vi.advanceTimersByTime(ROLL_MS);
    expect(send).toHaveBeenCalledWith({ type: 'roll' });
  });

  it('drops the plan when the connection goes', () => {
    const v = view();
    const { send, rerender } = start(v);
    rerender({ v, ready: false });
    vi.advanceTimersByTime(10_000);
    expect(send).not.toHaveBeenCalled();
  });
});
