// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameView } from '../../net/protocol';
import { NUDGE_AFTER, NUDGE_MS, useNudge } from '../useNudge';

const view = () => ({ phase: 'rolling' }) as GameView;
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const start = (waiting = true) => renderHook((p) => useNudge(p.v, p.waiting), { initialProps: { v: view(), waiting } });

it('shows for one second after ten, and once per step', () => {
  const { result } = start();
  wait(NUDGE_AFTER - 1);
  expect(result.current).toBe(false);
  wait(1);
  expect(result.current).toBe(true);
  wait(NUDGE_MS);
  expect(result.current).toBe(false);
  wait(60_000);
  expect(result.current).toBe(false);
});

it('starts again with the next step, and never shows while others play', () => {
  const { result, rerender } = start();
  wait(9_000);
  rerender({ v: view(), waiting: true });
  wait(9_000);
  expect(result.current).toBe(false);
  wait(1_000);
  expect(result.current).toBe(true);
  rerender({ v: view(), waiting: false });
  expect(result.current).toBe(false);
  wait(60_000);
  expect(result.current).toBe(false);
});
