// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent, GameView } from '../net/protocol';
import type { BoardProps } from './contract';
import { NAMES, STATES } from './demo/samples';
import { Board, Dice, sound } from './index';
import { type Cue, type Shown, planBatch, shownOf } from './plan';
import { runSteps } from './runner';

const base = STATES.play;
const withTokens = (v: GameView, tokens: Record<number, [number, number]>): GameView =>
  ({ ...v, seats: v.seats.map((s) => ({ ...s, tokens: tokens[s.seat] ?? s.tokens })) });

// Seat 0 walks from 17 onto cell 20, where seat 1 has a real trap (marker 3).
const TRAP: GameEvent[] = [
  { type: 'rolled', seat: 0, dice: [3, 5] },
  { type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 },
  { type: 'trapped', seat: 0, token: 0, cell: 20, owner: 1, kind: 'home' },
  { type: 'markers_removed', ids: [3, 4, 5] },
  { type: 'bonus', seat: 0, reason: 'trapped' },
];
const trapFrom = withTokens(base, { 0: [17, -1] });
const trapEnd = (): GameView =>
  ({ ...withTokens(base, { 0: [-1, -1] }), markers: base.markers.filter((m) => m.owner !== 1) });

let hidden = false;
let reduced = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  reduced = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const run = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const props = (over: Partial<BoardProps> = {}): BoardProps =>
  ({ view: trapFrom, batch: null, onBatchDone: vi.fn(), me: 0, names: NAMES, moving: null, placing: null, ...over });

/** What is on the page: token transforms and the number of flags per cell. */
const picture = (root: HTMLElement) => ({
  tokens: [...root.querySelectorAll<HTMLElement>('[data-token]')].map((e) => `${e.dataset.token} ${e.style.transform} ${e.style.opacity}`),
  markers: [...root.querySelectorAll<SVGElement>('[data-markers]')].map((e) => `${e.getAttribute('transform')} ${e.dataset.markers}`).sort(),
});
const idlePicture = (view: GameView) => {
  const { container, unmount } = render(<Board {...props({ view })} />);
  const p = picture(container);
  unmount();
  return p;
};

describe('a batch ends exactly once and shows the view', () => {
  it('after playing in full', async () => {
    const view = trapEnd();
    const p = props({ batch: { seq: 7, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(1000);
    expect(p.onBatchDone).not.toHaveBeenCalled();
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(p.onBatchDone).toHaveBeenCalledWith(7);
    expect(picture(container)).toEqual(idlePicture(view));
  });

  it('under StrictMode', async () => {
    const view = trapEnd();
    const p = props({ batch: { seq: 1, events: TRAP, view } });
    const { container } = render(<StrictMode><Board {...p} /></StrictMode>);
    await run(1000);
    expect(p.onBatchDone).not.toHaveBeenCalled();
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
  });

  it('with no events', async () => {
    const p = props({ batch: { seq: 2, events: [], view: trapEnd() } });
    render(<Board {...p} />);
    await run(0);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
  });

  it('when the tab is hidden from the start', async () => {
    hidden = true;
    const view = trapEnd();
    const p = props({ batch: { seq: 3, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(0);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
  });

  it('when the tab becomes hidden half way', async () => {
    const view = trapEnd();
    const p = props({ batch: { seq: 4, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(900);
    hidden = true;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
  });

  it('when unmounted half way', async () => {
    const p = props({ batch: { seq: 5, events: TRAP, view: trapEnd() } });
    const { unmount } = render(<Board {...p} />);
    await run(900);
    unmount();
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
  });

  it('when unmounted at once, before the first step', async () => {
    const p = props({ batch: { seq: 5, events: TRAP, view: trapEnd() } });
    const { unmount } = render(<Board {...p} />);
    unmount();
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
  });

  it('when remounted with a new key, or later', async () => {
    const view = trapEnd();
    const p = props({ batch: { seq: 6, events: TRAP, view } });
    const { container, rerender, unmount } = render(<Board key="a" {...p} />);
    await run(900);
    rerender(<Board key="b" {...p} />);
    await run(100);
    expect(p.onBatchDone).not.toHaveBeenCalled();
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
    unmount();
    const again = render(<Board {...p} />);
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(again.container)).toEqual(idlePicture(view));
  });

  it('with reduced motion', async () => {
    reduced = true;
    const view = trapEnd();
    const p = props({ batch: { seq: 8, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(9000);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
  });

  it('when a newer batch replaces it', async () => {
    const mid = trapEnd();
    const end = withTokens(mid, { 0: [0, -1] });
    const p = props({ batch: { seq: 9, events: TRAP, view: mid } });
    const { container, rerender } = render(<Board {...p} />);
    await run(900);
    rerender(<Board {...p} batch={{ seq: 10, view: end, events: [{ type: 'moved', seat: 0, token: 0, die: 0, from: -1, to: 0 }] }} />);
    await run(9000);
    expect((p.onBatchDone as ReturnType<typeof vi.fn>).mock.calls).toEqual([[9], [10]]);
    expect(picture(container)).toEqual(idlePicture(end));
  });

  it('when the browser cannot animate', async () => {
    const view = trapEnd();
    const boom = vi.fn(() => { throw new Error('no animation'); });
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = boom;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = props({ batch: { seq: 11, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(9000);
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
    expect(boom).toHaveBeenCalled();
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
  });

  it('and a tap skips the trap scene', async () => {
    const view = trapEnd();
    const p = props({ batch: { seq: 12, events: TRAP, view } });
    const { container } = render(<Board {...p} />);
    await run(620 + 330 + 100);
    expect(container.querySelector('.tl-trap')).not.toBeNull();
    await act(async () => { fireEvent.click(document.body); });
    expect(container.querySelector('.tl-trap')).toBeNull();
    await run(300);
    expect(p.onBatchDone).toHaveBeenCalledTimes(1);
    expect(picture(container)).toEqual(idlePicture(view));
  });
});

describe('runner', () => {
  const shown = shownOf(base);
  const step = { ms: 100, shown, cue: { kind: 'pause' } as Cue, scene: null };
  it('is ended by the watchdog when a timer is lost', () => {
    const onFinish = vi.fn();
    const real = globalThis.setTimeout;
    let calls = 0;
    // the first timer is the watchdog, the second one never fires
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((f: () => void, ms: number) =>
      (++calls === 2 ? 0 : real(f, ms))) as typeof setTimeout);
    runSteps({ steps: [step, step], end: shown, commit: () => {}, onFinish });
    vi.advanceTimersByTime(1000);
    expect(onFinish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
  it('finishes once when told several times', () => {
    const onFinish = vi.fn();
    const r = runSteps({ steps: [step], end: shown, commit: () => {}, onFinish });
    r.finish();
    r.finish();
    vi.advanceTimersByTime(5000);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});

describe('plan', () => {
  const kinds = (events: GameEvent[], from: Shown, view: GameView) => planBatch(events, from, view).map((s) => s.cue.kind);

  it('moves cell by cell, then plays a 1.6 s trap', () => {
    const steps = planBatch(TRAP, shownOf(trapFrom), trapEnd());
    expect(steps.filter((s) => s.cue.kind === 'hop').map((s) => s.shown.tokens[0][0])).toEqual([18, 19, 20]);
    expect(steps.filter((s) => s.scene !== null).reduce((t, s) => t + s.ms, 0)).toBe(1600);
    expect(steps[steps.length - 1].shown.tokens).toEqual(shownOf(trapEnd()).tokens);
  });

  it('plays one scene and one trip home for several markers on a cell', () => {
    const at = { seat: 0, token: 0, cell: 31 };
    const events: GameEvent[] = [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 30, to: 31 },
      { type: 'bluffed', ...at, owner: 3 },
      { type: 'trapped', ...at, owner: 1, kind: 'home' },
      { type: 'trapped', ...at, owner: 2, kind: 'home' },
      { type: 'markers_removed', ids: [3, 4, 5, 6, 7, 8, 9] },
    ];
    const steps = planBatch(events, shownOf(base), base);
    expect(steps.map((s) => s.cue.kind)).toEqual(['hop', 'bluff', 'trap', 'trap', 'trap', 'vanish']);
    const trap = steps[2].cue;
    expect(trap.kind === 'trap' && trap.owners).toEqual([1, 2]);
  });

  it('starts from the event positions when the view is already newer', () => {
    const steps = planBatch(TRAP, shownOf(trapEnd()), trapEnd());
    expect(steps[0].shown.tokens[0][0]).toBe(17);
  });

  it('covers slides, captures, home and win', () => {
    expect(kinds([
      { type: 'moved', seat: 0, token: 0, die: 0, from: 14, to: 15 },
      { type: 'slid', seat: 0, token: 0, kind: 'ladder', from: 15, to: 22 },
      { type: 'captured', by: 0, seat: 1, token: 0, cell: 22 },
      { type: 'reached_home', seat: 0, token: 1 },
      { type: 'won', seat: 0, seats: [0] },
    ], shownOf(base), base)).toEqual(['hop', 'slide', 'capture', 'home', 'win']);
  });
});

describe('input', () => {
  it('offers movable tokens as named buttons', () => {
    const onMove = vi.fn();
    render(<Board {...props({ view: STATES.moving, moving: { die: 0, onMove } })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move token 1 from Fox side, step 10 to Frog side, step 10, up a ladder' }));
    expect(onMove).toHaveBeenCalledWith({ token: 0, die: 0 });
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('gives a tap between two tokens to the nearest one', () => {
    const onMove = vi.fn();
    const { container } = render(<Board {...props({ view: STATES.moving, moving: { die: 0, onMove } })} />);
    const inner = container.querySelector<HTMLElement>('.tl-inner')!;
    inner.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 340 }) as DOMRect;
    const px = 340 / 15;
    const [first, second] = screen.getAllByRole('button');
    // token 1 stands on (1.5, 8.5); hit the other button's element close to it
    fireEvent.click(second, { detail: 1, clientX: 2.3 * px, clientY: 8.9 * px });
    expect(onMove).toHaveBeenLastCalledWith({ token: 0, die: 0 });
    fireEvent.click(first, { detail: 1, clientX: 7.5 * px, clientY: 7.5 * px });
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it('names placeable cells and says which trap is real', () => {
    const onTapCell = vi.fn();
    render(<Board {...props({ view: STATES.placing, placing: { cells: [5, 20], real: 20, seat: 0, onTapCell } })} />);
    expect(screen.getAllByRole('button')).toHaveLength(16);
    expect(screen.getByRole('button', { name: 'Frog side, step 8, real trap' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Fox side, step 6, fake trap' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fox side, step 8' }));
    expect(onTapCell).toHaveBeenCalledWith(7);
  });

  it('draws a real marker differently only for its owner', () => {
    const one = (real: boolean | null) => {
      const { container, unmount } = render(<Board {...props({ view: { ...base, markers: [{ id: 0, owner: 0, cell: 7, real, kind: null }] } })} />);
      const html = container.querySelector('[data-markers]')!.outerHTML;
      unmount();
      return html;
    };
    expect(one(null)).toBe(one(false));
    expect(one(true)).not.toBe(one(false));
  });
});

describe('snakes and ladders on demand', () => {
  const px = 340 / 15;
  const board = (over: Partial<BoardProps>) => {
    const r = render(<Board {...props(over)} />);
    const inner = r.container.querySelector<HTMLElement>('.tl-inner')!;
    inner.getBoundingClientRect = () => ({ left: 0, top: 0, width: 340, height: 340 }) as DOMRect;
    const tap = (x: number, y: number) => act(async () => { fireEvent.click(inner, { detail: 1, clientX: x * px, clientY: y * px }); });
    const lit = () => [...r.container.querySelectorAll<SVGElement>('[data-lit]')].map((e) => e.dataset.lit);
    const strength = () => r.container.querySelector('.tl-links')!.classList[2];
    return { ...r, tap, lit, strength };
  };

  it('a tap picks one out for two seconds', async () => {
    const b = board({ view: base });
    expect(b.strength()).toBe('is-full');
    await b.tap(3.1, 7.4); // body of the snake
    expect(b.lit()).toEqual(['snake-12']);
    expect(b.strength()).toBe('is-quiet');
    await run(1900);
    expect(b.lit()).toHaveLength(1);
    await run(200);
    expect(b.lit()).toEqual([]);
  });

  it('never takes a tap from a token, a marker or a placeable cell', async () => {
    const onTapCell = vi.fn();
    const idle = board({ view: { ...base, seats: [{ seat: 0, placed: true, tokens: [11, -1] }, ...base.seats.slice(1)] } });
    await idle.tap(0.6, 7.4); // a token next to the snake
    await idle.tap(3.5, 8.0); // a marker next to the snake
    expect(idle.lit()).toEqual([]);
    idle.unmount();
    const b = board({ view: STATES.placing, placing: { cells: [], real: null, seat: 0, onTapCell } });
    expect(b.strength()).toBe('is-calm');
    await b.tap(3.5, 8.6);
    expect(onTapCell).toHaveBeenCalledWith(7);
    expect(b.lit()).toEqual([]);
  });

  it('a die that leads to a slide picks out that slide only', async () => {
    const moving = { die: 0, onMove: vi.fn() };
    const b = board({ view: STATES.moving, moving });
    expect(b.lit()).toEqual(['ladder-15']);
    expect(b.strength()).toBe('is-quiet');
    await b.tap(4.1, 10.4); // near another slide: a move is on offer, so nothing changes
    expect(b.lit()).toEqual(['ladder-15']);
    b.rerender(<Board {...props({ view: STATES.moving, moving: { ...moving, die: 1 } })} />);
    expect(b.lit()).toEqual([]);
    expect(b.strength()).toBe('is-quiet'); // only the token, its path and its goal stand out
  });
});

describe('dice', () => {
  const dice = { seat: 0, canRoll: false, onRoll: vi.fn(), onSelect: vi.fn(), selected: null };
  it('names each state', () => {
    const { rerender } = render(<Dice {...dice} dice={[5, 5]} usable={[true, false]} selected={0} />);
    expect(screen.getByRole('button', { name: 'Die 1: 5, selected' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Die 2: 5, same as die 1' })).toBeTruthy();
    rerender(<Dice {...dice} dice={[2, 5]} usable={[true, false]} />);
    expect(screen.getByRole('button', { name: 'Die 2: 5, no move' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Die 1: 2' }));
    expect(dice.onSelect).toHaveBeenCalledWith(0);
  });
  it('rolls once per offer', () => {
    render(<Dice {...dice} canRoll dice={null} usable={[false, false]} />);
    const roll = screen.getByRole('button', { name: 'Roll' });
    fireEvent.click(roll);
    fireEvent.click(roll);
    expect(dice.onRoll).toHaveBeenCalledTimes(1);
  });
});

describe('sound', () => {
  it('remembers the choice and never throws without audio', () => {
    sound.setEnabled(false);
    expect(sound.isEnabled()).toBe(false);
    expect(localStorage.getItem('trap-ludo.sound')).toBe('off');
    sound.setEnabled(true);
    sound.unlock();
    sound.tap();
    sound.win();
    expect(sound.isEnabled()).toBe(true);
  });
});

describe('trap types, teams and blitz', () => {
  const at = { seat: 0, token: 0, cell: 20 };
  const walk: GameEvent = { type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 };
  const plan = (events: GameEvent[], view: GameView) => planBatch(events, shownOf(trapFrom), view);

  it('no trap takes longer than the classic one', () => {
    const time = (events: GameEvent[]) => plan(events, base).filter((s) => ['trap', 'swap', 'loot'].includes(s.cue.kind)).reduce((sum, s) => sum + s.ms, 0);
    const swapped: GameEvent = { type: 'swapped', seat: 0, token: 0, from: 20, to: 18, owner: 1, owner_token: 1, owner_from: 5, owner_to: 7 };
    expect(time([walk, { type: 'trapped', ...at, owner: 1, kind: 'home' }])).toBe(1600);
    expect(time([walk, { type: 'trapped', ...at, owner: 1, kind: 'freeze' }])).toBe(1600);
    expect(time([walk, { type: 'trapped', ...at, owner: 1, kind: 'swap' }, swapped])).toBe(1600);
    expect(time([walk, { type: 'trapped', ...at, owner: 1, kind: 'steal' }, { type: 'stolen', seat: 0, by: 1 }])).toBe(1600);
  });

  it('a frozen token stays, and the sign lasts until the turn is skipped', () => {
    const steps = plan([
      walk, { type: 'trapped', ...at, owner: 1, kind: 'freeze' }, { type: 'markers_removed', ids: [3, 4, 5] },
      { type: 'turn', seat: 1 }, { type: 'skipped', seat: 0 }, { type: 'turn', seat: 1 }, { type: 'no_move', seat: 1 },
    ], base);
    const [fly, vanish, skip] = [steps.find((s) => s.cue.kind === 'trap' && s.cue.phase === 'fly')!, steps.find((s) => s.cue.kind === 'vanish')!, steps.find((s) => s.cue.kind === 'skip')!];
    expect(fly.shown.tokens[0][0]).toBe(20);
    expect([fly, vanish, skip].map((s) => s.shown.frozen)).toEqual([[0], [0], []]);
    expect(steps[steps.length - 1].shown.turn).toBe(1);
  });

  it('a swap moves both tokens, even when the view is already newer', () => {
    const end = withTokens(base, { 0: [18, -1], 1: [22, 7] });
    const steps = planBatch([{ type: 'swapped', seat: 0, token: 0, from: 20, to: 18, owner: 1, owner_token: 1, owner_from: 5, owner_to: 7 }, { type: 'time_up' }], shownOf(end), end);
    expect(steps[0].shown.tokens).toEqual(shownOf(end).tokens);
    expect(steps.map((s) => s.cue.kind)).toEqual(['swap', 'time']);
  });

  for (const [name, still] of [['with animation', false], ['with reduced motion', true]] as const) {
    it(`ends every new event once, ${name}`, async () => {
      reduced = still;
      const view = { ...withTokens(base, { 0: [18, -1], 1: [22, 7] }), frozen: [2] };
      const events: GameEvent[] = [
        walk, { type: 'trapped', ...at, owner: 1, kind: 'swap' }, { type: 'swapped', seat: 0, token: 0, from: 20, to: 18, owner: 1, owner_token: 1, owner_from: 5, owner_to: 7 },
        { type: 'trapped', seat: 2, token: 0, cell: 5, owner: 1, kind: 'freeze' }, { type: 'trapped', ...at, owner: 1, kind: 'steal' }, { type: 'stolen', seat: 0, by: 1 },
        { type: 'skipped', seat: 3 }, { type: 'time_up' }, { type: 'won', seat: 0, seats: [0, 2] },
      ];
      const p = props({ batch: { seq: 3, events, view } });
      const { container } = render(<Board {...p} />);
      await run(20000);
      expect(p.onBatchDone).toHaveBeenCalledTimes(1);
      expect(picture(container)).toEqual(idlePicture(view));
      expect(screen.getByRole('img', { name: `${NAMES[2]} is frozen and misses a turn` })).toBeTruthy();
    });
  }

  it('puts the trap icon on the real flag only, and only where it is known', () => {
    const icons = (view: GameView) => {
      const { container, unmount } = render(<Board {...props({ view })} />);
      const found = [...container.querySelectorAll<SVGElement>('[data-kind]')].map((e) => e.dataset.kind);
      unmount();
      return found;
    };
    expect(icons(base)).toEqual([]); // classic keeps its teeth
    expect(icons(STATES.mixed)).toEqual(['freeze']);
    expect(icons(STATES.teams).sort()).toEqual(['steal', 'swap']);
    const unknown = STATES.mixed.markers.map((m) => ({ ...m, real: null, kind: null }));
    expect(icons({ ...STATES.mixed, markers: unknown })).toEqual([]);
  });

  it('shows the chosen trap and the flags of the partner while hiding', () => {
    const placing = { cells: [5, 20], real: 20, seat: 0, trap: 'freeze' as const, onTapCell: vi.fn() };
    const { container } = render(<Board {...props({ view: STATES.teamsPlacing, placing })} />);
    expect([...container.querySelectorAll<SVGElement>('[data-kind]')].map((e) => e.dataset.kind).sort()).toEqual(['freeze', 'steal']);
    expect(container.querySelectorAll('[data-markers]')).toHaveLength(5);
  });

  it('gives partners the same badge, and nobody one without teams', () => {
    const teams = (view: GameView) => {
      const { container, unmount } = render(<Board {...props({ view })} />);
      const found = [...container.querySelectorAll<SVGElement>('[data-team]')].map((e) => e.dataset.team);
      unmount();
      return found;
    };
    expect(teams(STATES.teams)).toEqual(['0', '1', '0', '1']);
    expect(teams(base)).toEqual([]);
  });

  it('draws a daily board with one player', () => {
    const { container } = render(<Board {...props({ view: STATES.daily3 })} />);
    expect(container.querySelectorAll('[data-token]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-markers]')).toHaveLength(6);
  });
});
