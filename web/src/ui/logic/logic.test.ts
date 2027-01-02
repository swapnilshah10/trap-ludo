import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../../net/protocol';
import { addEvents, emptyTally } from '../../net/tally';
import { narrate, winText, type Cast } from './narrate';
import { CLASSIC, optionsOn } from './options';
import { surprise } from './placement';
import { funnyLine, nearLines } from './results';
import { readCode } from './code';
import { changeDraft, createMessage, firstDraft, hardHelps, type Draft } from './setup';
import { reachOf, tipFor } from './tips';

const placeable = [0, 13, 26, 39].flatMap((s) => [5, 7, 9, 11].map((o) => s + o));
const cast: Cast = { names: { 0: 'Ada', 2: 'Rob' }, you: 0 };

describe('placement', () => {
  it('surprise always gives a cell that can hold a trap', () => {
    for (let i = 0; i < 300; i++) expect(placeable).toContain(surprise(placeable));
  });
});

describe('results line', () => {
  it('names who fell for whose trap and who was sent back most', () => {
    const t = addEvents(emptyTally(), [
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0, kind: 'home' },
      { type: 'captured', by: 0, seat: 2, token: 1, cell: 9 },
    ]);
    expect(funnyLine(t, cast)).toBe(
      'Rob walked straight into your trap. Rob went back to the yard twice and still blames the die.',
    );
  });
  it('counts two traps on one cell as one trip back', () => {
    const t = addEvents(emptyTally(), [
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0, kind: 'home' },
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 1, kind: 'home' },
    ]);
    expect(t.sentBack).toEqual({ 2: 1 });
  });
  it('mentions snakes when nothing worse happened', () => {
    const t = addEvents(emptyTally(), [{ type: 'slid', seat: 2, token: 0, kind: 'snake', from: 12, to: 5 }]);
    expect(funnyLine(t, cast)).toBe('The snakes had Rob for lunch once.');
  });
  it('is honest about a quiet game and about missed events', () => {
    expect(funnyLine(emptyTally(), cast)).toContain('Suspiciously peaceful');
    expect(funnyLine({ ...emptyTally(), partial: true }, cast)).toContain('You missed part');
    expect(funnyLine({ ...emptyTally(), partial: true, snakes: { 2: 2 } }, cast)).toContain('at least twice');
  });
});

const viewWith = (over: Partial<GameView>): GameView => ({
  phase: 'moving', seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens: [0, -1] }], turn: 0, die: 2, legal: [],
  rolls_used: 1, ranking: [], layout: { ladders: [[2, 9]], snakes: [[12, 5]], safe: [0, 8], placeable },
  options: CLASSIC, winners: [], frozen: [], rolls_total: 0, traps_each: 1, unsprung: [], ...over,
});

describe('ticker', () => {
  const tell = (events: GameEvent[], who = cast, view = viewWith({})) => narrate(events, view, who);
  it('tells who took which place', () => {
    const place = (seat: number): GameEvent[] => [{ type: 'reached_home', seat, token: 1 }, { type: 'finished', seat, place: 2 }, { type: 'turn', seat: 1 }];
    expect(tell(place(0))).toMatchObject({ headline: 'You finish #2!', verdict: true });
    expect(tell(place(2))).toMatchObject({ headline: 'Rob finishes #2!', verdict: false });
  });
  it('says what happened to the player, and why', () => {
    expect(tell([
      { type: 'moved', seat: 0, token: 0, from: 0, to: 4 },
      { type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2, kind: 'home' },
      { type: 'bonus', seat: 0, reason: 'trapped' },
    ])).toEqual({
      headline: 'Trapped by Rob. Back to the yard. Roll again.', verdict: true,
      full: 'You moved 4 cells. Trapped by Rob. Back to the yard. Roll again.',
    });
    expect(tell([{ type: 'slid', seat: 0, token: 0, kind: 'snake', from: 12, to: 5 }]).headline).toBe('Snake! Back 7 cells.');
  });
  it('promises another roll only when there is one', () => {
    expect(tell([{ type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2, kind: 'home' }, { type: 'turn', seat: 2 }]).headline)
      .toBe('Trapped by Rob. Back to the yard.');
  });
  it('explains why nothing could move', () => {
    const none: GameEvent[] = [{ type: 'rolled', seat: 0, die: 3 }, { type: 'no_move', seat: 0 }];
    expect(tell(none, cast, viewWith({ seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens: [-1, 56] }] })).headline).toContain('1 or a 6');
    expect(tell(none, cast, viewWith({ seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens: [54, -1] }] })).headline).toContain('The turn passes');
  });
  it('does not stress what only concerns others, except on a shared screen', () => {
    const events: GameEvent[] = [{ type: 'captured', by: 2, seat: 1, token: 0, cell: 4 }];
    expect(tell(events).verdict).toBe(false);
    expect(tell(events, { ...cast, you: null }).verdict).toBe(true);
  });
});

describe('tips', () => {
  const two = { seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens: [3, 20] }], legal: [{ token: 0 }, { token: 1 }] };
  it('come only when there is a choice, each once', () => {
    expect(tipFor(viewWith({ phase: 'rolling' }), [])).toBeNull();
    expect(tipFor(viewWith({ legal: [{ token: 0 }] }), [])).toBeNull();
    expect(tipFor(viewWith(two), [])?.id).toBe('token');
    expect(tipFor(viewWith({ ...two, rolls_used: 2 }), [])?.id).toBe('bonus');
    expect(tipFor(viewWith(two), ['token'])?.id).toBe('trap');
    expect(tipFor(viewWith(two), ['token', 'trap'])).toBeNull();
  });
  it('warn of a snake or a ladder at the end of a legal move', () => {
    const at = (tokens: number[], die: number) => reachOf(viewWith({ die, seats: [{ seat: 0, placed: true, armed: true, traps: 1, tokens }] }), { token: 0 });
    expect(at([0, -1], 2)).toBe('ladder');
    expect(at([6, -1], 6)).toBe('snake');
    expect(at([47, -1], 6)).toBeNull();
  });
});

describe('options', () => {
  const draft: Draft = { players: 2, bots: 0, level: 'easy', names: ['Ada'], options: CLASSIC };
  const teams = { ...CLASSIC, teams: true };
  it('are classic unless chosen', () => {
    expect(createMessage('friends', draft).options).toEqual(CLASSIC);
    expect(optionsOn(CLASSIC)).toEqual([]);
  });
  it('starts with 3 pieces against bots and 2 with friends', () => {
    expect(firstDraft('bot')).toMatchObject({ players: 2, bots: 1, options: { ...CLASSIC, pieces: 3 } });
    expect(firstDraft('friends').options).toEqual(CLASSIC);
    expect(firstDraft('local').options).toEqual(CLASSIC);
  });
  it('offers Hard only where it is better than Medium', () => {
    expect([1, 2, 3, 4].map((pieces) => hardHelps({ ...CLASSIC, pieces: pieces as 1 | 2 | 3 | 4 }))).toEqual([false, true, true, true]);
    expect(hardHelps({ ...CLASSIC, teams: true })).toBe(false);
  });
  it('keeps the number of pieces', () => {
    const three = changeDraft('bot', draft, { options: { ...CLASSIC, pieces: 3 } });
    expect(createMessage('bot', three).options?.pieces).toBe(3);
    expect(CLASSIC.pieces).toBe(2);
  });
  it('gives teams their four players, and drops teams with fewer', () => {
    const four = changeDraft('bot', draft, { options: teams });
    expect(four).toMatchObject({ players: 4, bots: 3 });
    expect(changeDraft('bot', four, { players: 3 }).options.teams).toBe(false);
  });
  it('names both partners when a team wins', () => {
    const names = { 0: 'Ada', 1: 'Bo', 2: 'Rob', 3: 'Kim' };
    expect(winText([0, 2], { names, you: 2 })).toBe('You and Ada win!');
    expect(winText([1, 3], { names, you: 2 })).toBe('Bo and Kim win!');
    expect(winText([0], { names, you: 0 })).toBe('You win!');
  });
  it('says what each kind of trap did, and sends back only with the classic one', () => {
    const fall = (kind: 'freeze' | 'swap' | 'steal'): GameEvent => ({ type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0, kind });
    expect(narrate([fall('freeze')], viewWith({}), cast).headline).toBe('Your trap froze Rob. They miss a turn.');
    expect(narrate([fall('steal'), { type: 'stolen', seat: 2, by: 0 }], viewWith({}), cast).headline).toBe('You took Rob’s turn. Play!');
    expect(narrate([{ type: 'time_up' }], viewWith({}), cast)).toMatchObject({ headline: 'Time is up. Last round!', verdict: true });
    expect(addEvents(emptyTally(), [fall('freeze'), fall('swap')]).sentBack).toEqual({});
  });
});

describe('room code', () => {
  it('is read from any way of writing it', () => {
    for (const text of ['MANGE', 'mange', ' m a n g e ', 'https://trapludo.in/r/MANGE', 'trapludo.in/r/mange?x=1',
      'Play Trap Ludo with me. Room MANGE: https://trapludo.in/r/MANGE']) expect(readCode(text)).toBe('MANGE');
    expect(readCode('man')).toBe('MAN');
    expect(readCode('https://example.com/other')).toBe('');
  });
});

describe('the traps that never went off', () => {
  const cast: Cast = { you: 0, names: { 0: 'You', 2: 'Rob', 3: 'Ann' } };
  const trap = (owner: number, seat: number | null, beside = false) =>
    ({ owner, cell: 9, kind: 'home' as const, near: seat === null ? null : { seat, beside } });
  it('tells who came close, from where you sit', () => {
    expect(nearLines([trap(0, 2, true)], cast, 1)).toEqual(['Rob missed your trap by 1 cell.']);
    expect(nearLines([trap(0, 2)], cast, 1)).toEqual(['Rob jumped right over your trap.']);
    expect(nearLines([trap(2, 0, true)], cast, 1)).toEqual(['You missed Rob’s trap by 1 cell.']);
    expect(nearLines([trap(2, 3)], cast, 1)).toEqual(['Ann jumped right over Rob’s trap.']);
    expect(nearLines([trap(2, null), trap(0, null)], cast, 1)).toEqual(['Nobody came near your trap.']);
    expect(nearLines([trap(2, null)], cast, 1)).toEqual(['Nobody came near Rob’s trap.']);
  });
  it('does not say that nobody came when your other trap went off', () => {
    expect(nearLines([trap(0, null)], cast, 2)).toEqual([]);
    expect(nearLines([trap(0, null), trap(0, null), trap(2, null)], cast, 2)).toEqual(['Nobody came near your trap.']);
  });
  it('puts your own first, says nothing twice and stops at three', () => {
    const lines = nearLines([trap(3, null), trap(2, 3), trap(3, 2, true), trap(2, 0), trap(2, 0), trap(0, null), trap(0, 2, true)], cast, 2);
    expect(lines).toEqual(['Rob missed your trap by 1 cell.', 'You jumped right over Rob’s trap.', 'Rob missed Ann’s trap by 1 cell.']);
  });
});
