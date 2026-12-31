// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tutorial, tutorialSeen } from './index';
import type { TutorialProps } from './Tutorial';

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const setup = (extra: Partial<TutorialProps> = {}) => {
  const onFinish = vi.fn();
  const onSkip = vi.fn();
  const view = render(<StrictMode><Tutorial onFinish={onFinish} onSkip={onSkip} {...extra} /></StrictMode>);
  return { onFinish, onSkip, ...view };
};
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const says = () => screen.getByRole('status').textContent;

/** Presses Next or whatever the lesson has focused, until the last card. */
async function playToEnd() {
  for (let i = 0; !screen.queryByRole('heading', { name: 'You know the game!' }); i++) {
    if (i > 150) throw new Error(`stuck at: ${says()}`);
    const cells = document.querySelectorAll<HTMLElement>('.tl-hit[aria-pressed]');
    const planted = [...cells].filter((c) => c.getAttribute('aria-pressed') === 'true');
    const next = document.querySelector('[data-next]');
    if (next) fireEvent.click(next);
    else if (cells.length > 0) fireEvent.click(planted.length < 3 ? [...cells].find((c) => !planted.includes(c))! : planted[0]!);
    else if (document.activeElement instanceof HTMLButtonElement) fireEvent.click(document.activeElement);
    await wait(700);
  }
}

describe('Tutorial', () => {
  it('plays the first move and lands on the next control', async () => {
    setup();
    click('Show me how');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Roll' }));
    click('Roll');
    await wait(1200);
    expect(says()).toContain('tap the 2');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Die 1: 2' }));
    click('Die 1: 2');
    click(/Move token 1/);
    await wait(2500);
    expect(says()).toContain('Up you go');
  });

  it('tells each step once, also after going back or starting again', async () => {
    const onStep = vi.fn();
    const { onFinish } = setup({ onStep });
    expect(onStep.mock.calls).toEqual([[1]]);
    click('Show me how');
    click('Previous step');
    click('Show me how');
    expect(onStep.mock.calls).toEqual([[1], [2]]);
    await playToEnd();
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n]);
    expect(onStep.mock.calls).toEqual(all);
    expect(screen.getByText('Now try it for real, against an Easy bot.')).toBeTruthy();
    click('Repeat the lesson');
    click('Show me how');
    expect(onStep.mock.calls).toEqual(all);
    await playToEnd();
    click('Play my first game');
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('ends with the words it is given', async () => {
    const { onFinish } = setup({ finish: { text: 'Your friends are waiting.', button: 'Back to the lobby' } });
    await playToEnd();
    expect(screen.getByText('Your friends are waiting.')).toBeTruthy();
    expect(screen.queryByText(/Easy bot/)).toBeNull();
    click('Back to the lobby');
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('can be skipped at once, and remembers it', () => {
    const { onSkip } = setup();
    expect(localStorage.getItem('trapludo.tutorial')).toBeNull();
    click('Skip');
    expect(onSkip).toHaveBeenCalledOnce();
    expect(localStorage.getItem('trapludo.tutorial')).toBe('1');
    expect(tutorialSeen()).toBe(true);
  });

  it('points harder after a while without a tap', async () => {
    const { container } = setup();
    const table = container.querySelector('.tut')!;
    expect(table.hasAttribute('data-strong')).toBe(false);
    await wait(6100);
    expect(table.hasAttribute('data-strong')).toBe(true);
    click('Show me how');
    expect(table.hasAttribute('data-strong')).toBe(false);
  });

  it('leaves no timer behind when it closes midway', async () => {
    const { unmount } = setup();
    const error = vi.spyOn(console, 'error');
    click('Show me how');
    click('Roll');
    await wait(200);
    unmount();
    await wait(0);
    expect(vi.getTimerCount()).toBe(0);
    await wait(10_000);
    expect(error).not.toHaveBeenCalled();
  });
});

describe('tutorialSeen', () => {
  it('works when storage is blocked', async () => {
    vi.resetModules();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const seen = await import('./seen');
    expect(seen.tutorialSeen()).toBe(false);
    seen.markTutorialSeen();
    expect(seen.tutorialSeen()).toBe(true);
  });
});
