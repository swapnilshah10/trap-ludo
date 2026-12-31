import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../../net/protocol';
import { addEvents, emptyTally } from '../../net/tally';
import { narrate, type Cast } from './narrate';
import { NO_CHOICE, stepOf, surprise, tapCell } from './placement';
import { funnyLine } from './results';
import { readCode } from './code';
import { reachOf, tipFor } from './tips';

const placeable = [0, 13, 26, 39].flatMap((s) => [3, 4, 5, 6, 7, 9, 11].map((o) => s + o));
const tapAll = (...cells: number[]) => cells.reduce((c, cell) => tapCell(c, cell, placeable), NO_CHOICE);
const cast: Cast = { names: { 0: 'Asha', 2: 'Ravi' }, you: 0 };

describe('placement', () => {
  it('picks three cells, then arms one of them', () => {
    expect(stepOf(tapAll(3, 4))).toBe('pick');
    expect(stepOf(tapAll(3, 4, 16))).toBe('arm');
    expect(tapAll(3, 4, 16, 4)).toEqual({ cells: [3, 4, 16], real: 4 });
    expect(tapAll(3, 4, 16, 4, 16).real).toBe(16);
  });
  it('takes a cell back while picking', () => expect(tapAll(3, 4, 3).cells).toEqual([4]));
  it('ignores cells that cannot hold a marker, and a fourth cell', () => {
    expect(tapAll(0, 12).cells).toEqual([]);
    expect(tapAll(3, 4, 16, 5)).toEqual({ cells: [3, 4, 16], real: null });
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
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0 },
      { type: 'captured', by: 0, seat: 2, token: 1, cell: 9 },
    ]);
    expect(funnyLine(t, cast)).toBe(
      'Ravi walked straight into your trap. Ravi went back to the yard twice and still blames the dice.',
    );
  });
  it('counts two traps on one cell as one trip back', () => {
    const t = addEvents(emptyTally(), [
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 0 },
      { type: 'trapped', seat: 2, token: 0, cell: 4, owner: 1 },
    ]);
    expect(t.sentBack).toEqual({ 2: 1 });
  });
  it('mentions fakes and snakes when nothing worse happened', () => {
    const t = addEvents(emptyTally(), [
      { type: 'bluffed', seat: 0, token: 0, cell: 4, owner: 2 },
      { type: 'slid', seat: 2, token: 0, kind: 'snake', from: 12, to: 3 },
    ]);
    expect(funnyLine(t, cast)).toBe('You stepped on a fake once and lived to tell it. The snakes had Ravi for lunch once.');
  });
  it('is honest about a quiet game and about missed events', () => {
    expect(funnyLine(emptyTally(), cast)).toContain('Suspiciously peaceful');
    expect(funnyLine({ ...emptyTally(), partial: true }, cast)).toContain('You missed part');
    expect(funnyLine({ ...emptyTally(), partial: true, fakesHit: { 2: 2 } }, cast)).toContain('at least twice');
  });
});

const viewWith = (over: Partial<GameView>): GameView => ({
  phase: 'moving', seats: [{ seat: 0, placed: true, tokens: [0, -1] }], markers: [], turn: 0, dice: [4, 2], legal: [],
  rolls_used: 1, ranking: [], layout: { ladders: [[1, 7], [2, 11]], snakes: [[12, 3], [10, 4]], safe: [0, 8], placeable }, ...over,
});

describe('ticker', () => {
  const tell = (events: GameEvent[], who = cast, view = viewWith({})) => narrate(events, view, who);
  it('says what happened to the player, and why', () => {
    expect(tell([
      { type: 'moved', seat: 0, token: 0, die: 1, from: 0, to: 4 },
      { type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2 },
      { type: 'bonus', seat: 0, reason: 'trapped' },
    ])).toEqual({
      headline: 'Trapped by Ravi. Back to the yard. Roll again.', verdict: true,
      full: 'You moved 4 cells. Trapped by Ravi. Back to the yard. Roll again.',
    });
    expect(tell([{ type: 'slid', seat: 0, token: 0, kind: 'snake', from: 12, to: 3 }]).headline).toBe('Snake! Back 9 cells.');
    expect(tell([{ type: 'bluffed', seat: 0, token: 0, cell: 4, owner: 2 }]).headline).toBe('Ravi’s flag was a fake. You are safe.');
  });
  it('promises another roll only when there is one', () => {
    expect(tell([{ type: 'trapped', seat: 0, token: 0, cell: 4, owner: 2 }, { type: 'turn', seat: 2 }]).headline)
      .toBe('Trapped by Ravi. Back to the yard.');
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
    const markers = [{ id: 0, owner: 2, cell: 11, real: null }];
    const legal = [{ token: 0, die: 1 }];
    // Two cells lead to a ladder whose top holds the flag.
    expect(tipFor(viewWith({ legal, markers }), 1, names, seen)?.text).toContain('Ravi’s flag');
    expect(tipFor(viewWith({ legal }), 1, names, seen)?.id).toBe('ladder');
    expect(reachOf(viewWith({ dice: [6, 4], seats: [{ seat: 0, placed: true, tokens: [4, -1] }] }), { token: 0, die: 0 }).slide).toBe('snake');
  });
  it('finds nothing in the home column', () => {
    expect(reachOf(viewWith({ dice: [6, 4], seats: [{ seat: 0, placed: true, tokens: [47, -1] }] }), { token: 0, die: 0 }))
      .toEqual({ slide: null, flagOwner: null });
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
