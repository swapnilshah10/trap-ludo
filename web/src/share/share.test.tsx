// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from './draw';
import { ending, type Ending, ENDINGS, fake, trap } from './demo/games';
import { gameOf, momentsOf } from './moment';
import { fit, squeeze, wrap } from './text';
import { dailyWords, letters, tidyName, wordsFor } from './words';

const FILE = new File(['x'], 'trap-ludo.png', { type: 'image/png' });
const drawn: Card[] = [];
let works = true;
vi.mock('./draw', async (load) => ({
  ...(await load<typeof import('./draw')>()),
  drawCard: async (card: Card) => { if (!works) throw new Error('no canvas'); drawn.push(card); return FILE; },
}));

const game = (e: Ending) => gameOf(e.room, e.view, e.you, e.log);
const best = (e: Ending) => momentsOf(game(e))[0]!;
const words = (e: Ending) => wordsFor(best(e), game(e), Object.fromEntries(e.room.players.map((p) => [p.seat, p.name])));

describe('the best moment', () => {
  it.each([
    ['trap', 'trap'], ['freeze', 'trap'], ['swap', 'trap'], ['steal', 'trap'], ['fell', 'trap'], ['local', 'trap'],
    ['bluff', 'bluff'], ['comeback', 'comeback'], ['team', 'team'], ['win', 'win'], ['lose', 'win'],
  ])('%s', (name, kind) => expect(best(ENDINGS[name]!).kind).toBe(kind));

  it('prefers the trap that hurt most, and my own', () => {
    const e = ending({ names: ['A', 'B'], tokens: {}, ranking: [0, 1], steps: [{ events: trap(1, 0, 'home', 50) }, { events: trap(0, 1, 'home', 20) }, { events: trap(0, 1, 'home', 52) }] });
    expect(best(e)).toMatchObject({ owner: 0, victim: 1, toGo: 4 });
  });

  it('leaves out what happened between other players, and the fakes of a partner', () => {
    const others = ending({ names: ['A', 'B', 'C'], tokens: {}, ranking: [1, 2, 0], steps: [{ events: trap(1, 2, 'home', 50) }] });
    expect(momentsOf(game(others)).map((m) => m.kind)).toEqual(['win']);
    const team = ending({ names: ['A', 'B', 'C', 'D'], tokens: {}, ranking: [1, 3, 0, 2], winners: [1, 3], options: { teams: true }, steps: [{ events: fake(0, 2, 20) }] });
    expect(momentsOf(game(team)).map((m) => m.kind)).toEqual(['team']);
  });

  it('works without any events', () => {
    expect(momentsOf({ ...game(ENDINGS.win!), log: [] })).toHaveLength(1);
  });
});

describe('the words', () => {
  it('speaks for the player, or about both on one phone', () => {
    expect(words(ENDINGS.trap!)).toEqual({ title: 'Rob fell into my trap', line: '7 steps from home. Ouch.' });
    expect(words(ENDINGS.fell!).title).toBe('I walked right into the trap of Milo');
    expect(words(ENDINGS.local!).title).toBe('Leo fell into the trap of Uncle Bob');
  });

  it('shortens names between whole characters', () => {
    expect(letters('👨‍👩‍👧‍👦a')).toHaveLength(2);
    expect(tidyName('👨‍👩‍👧‍👦'.repeat(20))).toBe(`${'👨‍👩‍👧‍👦'.repeat(15)}…`);
    expect(tidyName('  ')).toBe('Someone');
  });

  it('names nobody in the daily picture', () => {
    expect(dailyWords({ number: 3, rolls: 20, streak: 2, better_than: 0 })).toEqual({ title: 'Daily board 3', line: '2 days in a row' });
    expect(dailyWords({ number: 3, rolls: 20, streak: 1, better_than: null }).line).toBe('Can you do it in fewer?');
  });
});

describe('fitting text', () => {
  const measure = (s: string, size: number) => letters(s).length * size * 0.5;
  it('keeps every line inside the box', () => {
    const text = `${'W'.repeat(40)} fell into my trap`;
    const { size, lines } = fit(text, { width: 960, height: 268, size: 132, least: 60, lead: 1.02 }, measure);
    expect(lines.every((l) => measure(l, size) <= 960)).toBe(true);
    expect(lines.join('').replace(/ /g, '')).toBe(text.replace(/ /g, ''));
  });
  it('balances lines and squeezes labels', () => {
    expect(wrap('a bb ccc', 4, (s) => s.length)).toEqual(['a bb', 'ccc']);
    expect(fit('one two three', { width: 100, height: 100, size: 20, least: 20, lead: 1 }, measure).lines).toEqual(['one two', 'three']);
    const label = squeeze('W'.repeat(30), 100, 36, measure);
    expect(label.text.endsWith('…')).toBe(true);
    expect(measure(label.text, label.size)).toBeLessThanOrEqual(100);
  });
});

describe('the dialog', () => {
  const share = vi.fn();
  const writeText = vi.fn();
  beforeEach(() => {
    works = true;
    drawn.length = 0;
    share.mockReset().mockResolvedValue(undefined);
    writeText.mockReset().mockResolvedValue(undefined);
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
    Object.assign(navigator, { share, canShare: () => true, clipboard: { writeText } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await act(async () => { await new Promise((r) => setTimeout(r, 60)); }); };
  const open = async (e = ENDINGS.trap!) => {
    const { ShareButton } = await import('./index');
    render(<ShareButton {...e} />);
    expect(drawn).toHaveLength(0);
    await press('Share');
  };

  it('sends the picture with the text and the link', async () => {
    await open();
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Rob fell into my trap. 7 steps from home. Ouch.');
    await press('Send picture');
    expect(share).toHaveBeenCalledWith({ files: [FILE], text: `Rob fell into my trap. 7 steps from home. Ouch. ${location.origin}/` });
    share.mockRejectedValue(new DOMException('closed', 'AbortError'));
    await press('Send picture');
    expect(screen.queryByText(/did not open/)).toBeNull();
    share.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await press('Send picture');
    expect(screen.getByText(/did not open/)).toBeTruthy();
  });

  it('shows another moment', async () => {
    await open();
    await press('Show another moment');
    expect(drawn.map((c) => c.words.title)).toEqual(['Rob fell into my trap', 'I won!']);
  });

  it('saves instead when the browser cannot share files, and copies the link', async () => {
    Object.assign(navigator, { canShare: () => false });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await open();
    expect(screen.queryByRole('button', { name: 'Send picture' })).toBeNull();
    await press('Save picture');
    expect(click).toHaveBeenCalledOnce();
    await press('Copy link');
    expect(writeText.mock.calls[0]![0]).toContain(location.origin);
    writeText.mockRejectedValue(new Error('no'));
    await press('Copy link');
    expect(screen.getByText(/Copy this link/)).toBeTruthy();
  });

  it('still offers the link when the picture fails', async () => {
    works = false;
    await open();
    expect(screen.getByRole('alert').textContent).toMatch(/could not draw/);
    expect(screen.queryByRole('button', { name: 'Send picture' })).toBeNull();
    await press('Copy link');
    expect(writeText).toHaveBeenCalledOnce();
  });
});

describe('the art', () => {
  it('has only fixed colours', async () => {
    const { dailyCard, gameCard, svgOf } = await vi.importActual<typeof import('./draw')>('./draw');
    const cards = [...Object.values(ENDINGS).map((e) => gameCard(best(e), game(e), {}, 'x')), dailyCard({ number: 1, rolls: 9, streak: 9, better_than: 50 }, 'x')];
    for (const card of cards) {
      const svg = svgOf(card, 2);
      expect(svg).not.toMatch(/var\(|color-mix|NaN|undefined/);
      expect(svg).toContain('width="2160"');
    }
  });
});
