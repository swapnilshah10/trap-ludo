import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../../net/protocol';
import { addEvents, emptyTally } from '../../net/tally';
import { narrate, winText, type Cast } from './narrate';
import { CLASSIC, optionsOn } from './options';
import { NO_CHOICE, stepOf, surprise, tapCell } from './placement';
import { funnyLine } from './results';
import { readCode } from './code';
import { changeDraft, createMessage, type Draft } from './setup';
import { reachOf, tipFor } from './tips';

const placeable = [0, 13, 26, 39].flatMap((s) => [5, 7, 9, 11].map((o) => s + o));
const tapAll = (...cells: number[]) => cells.reduce((c, cell) => tapCell(c, cell, placeable), NO_CHOICE);
const cast: Cast = { names: { 0: 'Ada', 2: 'Rob' }, you: 0 };

describe('placement', () => {
  it('picks three cells, then arms one of them', () => {
    expect(stepOf(tapAll(5, 7))).toBe('pick');
    expect(stepOf(tapAll(5, 7, 18))).toBe('arm');
    expect(tapAll(5, 7, 18, 7)).toEqual({ cells: [5, 7, 18], real: 7 });
    expect(tapAll(5, 7, 18, 7, 18).real).toBe(18);
  });
  it('takes a cell back while picking', () => expect(tapAll(5, 7, 5).cells).toEqual([7]));
  it('ignores cells that cannot hold a marker, and a fourth cell', () => {
    expect(tapAll(0, 12).cells).toEqual([]);
    expect(tapAll(5, 7, 18, 9)).toEqual({ cells: [5, 7, 18], real: null });
  });
  it('surprise always gives a legal, complete choice', () => {
    for (let i = 0; i < 300; i++) {
      const c = surprise(placeable);
      expect(new Set(c.cells).size).toBe(3);
      expect(c.cells.every((x) => placeable.includes(x))).toBe(true);
      expect(stepOf(c)).toBe('confirm');
    }
  });
});

describe('results line', () => {
  it('names who fell for whose trap and who was sent back most', () => {
    const t = addEvents(emptyTally(), [
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0, kind: 'home' },
      { type: 'captured', by: 0, seat: 2, token: 1, cell: 9 },
    ]);
    expect(funnyLine(t, cast)).toBe(
      'Rob walked straight into your trap. Rob went back to the yard twice and still blames the dice.',
    );
  });
  it('counts two traps on one cell as one trip back', () => {
    const t = addEvents(emptyTally(), [
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0, kind: 'home' },
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 1, kind: 'home' },
    ]);
    expect(t.sentBack).toEqual({ 2: 1 });
  });
  it('mentions fakes and snakes when nothing worse happened', () => {
    const t = addEvents(emptyTally(), [
      { type: 'bluffed', seat: 0, token: 0, cell: 4, owner: 2 },
      { type: 'slid', seat: 2, token: 0, kind: 'snake', from: 12, to: 5 },
    ]);
    expect(funnyLine(t, cast)).toBe('You stepped on a fake once and lived to tell it. The snakes had Rob for lunch once.');
  });
  it('is honest about a quiet game and about missed events', () => {
    expect(funnyLine(emptyTally(), cast)).toContain('Suspiciously peaceful');
    expect(funnyLine({ ...emptyTally(), partial: true }, cast)).toContain('You missed part');
    expect(funnyLine({ ...emptyTally(), partial: true, fakesHit: { 2: 2 } }, cast)).toContain('at least twice');
  });
});

const viewWith = (over: Partial<GameView>): GameView => ({
  phase: 'moving', seats: [{ seat: 0, placed: true, tokens: [0, -1] }], markers: [], turn: 0, dice: [4, 2], legal: [],
  rolls_used: 1, ranking: [], layout: { ladders: [[2, 9]], snakes: [[12, 5]], safe: [0, 8], placeable },
  options: CLASSIC, winners: [], frozen: [], rolls_total: 0, ...over,
});

describe('ticker', () => {
  const tell = (events: GameEvent[], who = cast, view = viewWith({})) => narrate(events, view, who);
  it('says what happened to the player, and why', () => {
    expect(tell([
      { type: 'moved', seat: 0, token: 0, die: 1, from: 0, to: 4 },
      { type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2, kind: 'home' },
      { type: 'bonus', seat: 0, reason: 'trapped' },
    ])).toEqual({
      headline: 'Trapped by Rob. Back to the yard. Roll again.', verdict: true,
      full: 'You moved 4 cells. Trapped by Rob. Back to the yard. Roll again.',
    });
    expect(tell([{ type: 'slid', seat: 0, token: 0, kind: 'snake', from: 12, to: 5 }]).headline).toBe('Snake! Back 7 cells.');
    expect(tell([{ type: 'bluffed', seat: 0, token: 0, cell: 4, owner: 2 }]).headline).toBe('Rob’s flag was a fake. You are safe.');
  });
  it('promises another roll only when there is one', () => {
    expect(tell([{ type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2, kind: 'home' }, { type: 'turn', seat: 2 }]).headline)
      .toBe('Trapped by Rob. Back to the yard.');
  });
  it('explains why nothing could move', () => {
    const none: GameEvent[] = [{ type: 'rolled', seat: 0, dice: [2, 3] }, { type: 'no_move', seat: 0 }];
    expect(tell(none, cast, viewWith({ seats: [{ seat: 0, placed: true, tokens: [-1, 56] }] })).headline).toContain('1 or a 6');
    expect(tell(none, cast, viewWith({ seats: [{ seat: 0, placed: true, tokens: [54, -1] }] })).headline).toContain('Neither die fits');
  });
  it('does not stress what only concerns others, except on a shared screen', () => {
    const events: GameEvent[] = [{ type: 'captured', by: 2, seat: 1, token: 0, cell: 4 }];
    expect(tell(events).verdict).toBe(false);
    expect(tell(events, { ...cast, you: null }).verdict).toBe(true);
  });
});

describe('tips', () => {
  const names = cast.names;
  it('comes in the order of a first turn, each once', () => {
    expect(tipFor(viewWith({ phase: 'rolling', rolls_used: 0 }), null, names, [])?.id).toBe('roll');
    expect(tipFor(viewWith({}), null, names, ['roll'])?.id).toBe('pick');
    expect(tipFor(viewWith({}), 0, names, ['roll', 'pick'])?.id).toBe('token');
    expect(tipFor(viewWith({ phase: 'rolling' }), null, names, [])?.id).toBe('bonus');
    expect(tipFor(viewWith({}), 0, names, ['roll', 'pick', 'token'])).toBeNull();
  });
  it('warns of a flag, a snake or a ladder at the end of a legal move', () => {
    const seen = ['pick', 'token'] as const;
    const markers = [{ id: 0, owner: 2, cell: 9, real: null, kind: null }];
    const legal = [{ token: 0, die: 1 }];
    // Two cells lead to a ladder whose top holds the flag.
    expect(tipFor(viewWith({ legal, markers }), 1, names, seen)?.text).toContain('Rob’s flag');
    expect(tipFor(viewWith({ legal }), 1, names, seen)?.id).toBe('ladder');
    expect(reachOf(viewWith({ dice: [6, 4], seats: [{ seat: 0, placed: true, tokens: [6, -1] }] }), { token: 0, die: 0 }).slide).toBe('snake');
  });
  it('finds nothing in the home column', () => {
    expect(reachOf(viewWith({ dice: [6, 4], seats: [{ seat: 0, placed: true, tokens: [47, -1] }] }), { token: 0, die: 0 }))
      .toEqual({ slide: null, flagOwner: null });
  });
});

describe('options', () => {
  const draft: Draft = { players: 2, bots: 0, level: 'easy', names: ['Ada'], options: CLASSIC };
  const teams = { ...CLASSIC, teams: true };
  it('are classic unless chosen', () => {
    expect(createMessage('friends', draft).options).toEqual(CLASSIC);
    expect(optionsOn(CLASSIC)).toEqual([]);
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
  it('does not warn of the flags of a partner', () => {
    const view = viewWith({ dice: [6, 5], options: teams, markers: [{ id: 0, owner: 2, cell: 5, real: true, kind: null }] });
    expect(reachOf(view, { token: 0, die: 1 }).flagOwner).toBeNull();
    expect(reachOf({ ...view, options: CLASSIC }, { token: 0, die: 1 }).flagOwner).toBe(2);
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
    for (const text of ['MANGE', 'mange', ' m a n g e ', 'https://ludo.silentkillerop.me/r/MANGE', 'ludo.silentkillerop.me/r/mange?x=1',
      'Play Trap Ludo with me. Room MANGE: https://ludo.silentkillerop.me/r/MANGE']) expect(readCode(text)).toBe('MANGE');
    expect(readCode('man')).toBe('MAN');
    expect(readCode('https://example.com/other')).toBe('');
  });
});
