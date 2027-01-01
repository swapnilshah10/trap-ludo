// The lesson against docs/RULES.md. The rules are written out again here, by
// hand, so that a slip in referee.ts cannot hide itself.
import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../net/protocol';
import { LAYOUT, legalMoves, newGame, plant, play, roll } from './referee';
import { RIVAL, STEPS, YOU } from './steps';
import { type Action, type Tutor, autoMoveOf, begin, finished, lineOf, markOf, pointsOf, reduce, stepNow } from './tutor';

const HEADS: Record<number, number> = { 12: 5 };
const FEET: Record<number, number> = { 2: 9 };
const TRAP_SPOTS = [5, 7, 9, 11];
const cellAt = (seat: number, p: number) => (p < 0 || p > 50 ? null : (13 * seat + p) % 52);

function checkView(v: GameView) {
  expect(v.layout).toEqual({
    ladders: [[2, 9], [15, 22], [28, 35], [41, 48]],
    snakes: [[12, 5], [25, 18], [38, 31], [51, 44]],
    safe: [0, 8, 13, 21, 26, 34, 39, 47],
    placeable: [0, 13, 26, 39].flatMap((s) => TRAP_SPOTS.map((o) => s + o)),
  });
  expect(v.seats.map((s) => s.seat)).toEqual([0, 2]); // two players sit on seats 0 and 2
  for (const { seat, tokens } of v.seats) for (const p of tokens) {
    expect(p).toBeGreaterThanOrEqual(-1);
    expect(p).toBeLessThanOrEqual(56);
    const cell = cellAt(seat, p);
    if (cell !== null) expect(cell % 13 in HEADS || cell % 13 in FEET, `a token rests on a slide at ${cell}`).toBe(false);
  }
  expect(JSON.stringify(v)).not.toContain('"owner"'); // no trap ever reaches the screen
  expect([v.options, v.frozen]).toEqual([{ length: 'normal', teams: false, traps: 'classic', pieces: 2 }, []]);
  expect(v.die !== null).toBe(v.phase === 'moving');
  const tokens = v.seats.find((s) => s.seat === v.turn)!.tokens;
  const die = v.die;
  const legal = die === null ? [] : [0, 1].filter((token) => {
    const p = tokens[token]!;
    return p === -1 ? die === 1 || die === 6 : p !== 56 && p + die <= 56;
  }).map((token) => ({ token }));
  expect(v.legal).toEqual(legal);
}

const send = (s: Tutor, a: Action): Tutor => {
  const next = reduce(s, a);
  checkView(next.game.view);
  if (next.batch && next.batch !== s.batch) expect(next.batch.view).toBe(next.game.view);
  const { title, text } = lineOf(next);
  expect(title.length).toBeLessThanOrEqual(30);
  expect(text.length).toBeLessThanOrEqual(76);
  return next;
};

/** One step of doing what the lesson asks for. */
function next(s: Tutor, cell: number): Tutor {
  if (s.stage === 'busy') return send(s, { type: 'batchDone', seq: s.seq });
  if (s.stage === 'watch') return send(s, { type: 'rival' });
  if (s.stage === 'done') return send(s, { type: 'next' });
  if (s.stage === 'roll') return send(s, { type: 'roll' });
  if (s.stage === 'place') return s.cell === null ? send(s, { type: 'cell', cell }) : send(s, { type: 'plant' });
  const auto = autoMoveOf(s);
  const p = pointsOf(s)[0];
  if (auto) return send(s, { type: 'move', move: auto });
  if (typeof p === 'object' && 'token' in p) return send(s, { type: 'move', move: { token: p.token } });
  throw new Error('nothing to do');
}

function playThrough(cell: number) {
  let s = begin();
  checkView(s.game.view);
  const seen: GameEvent[][] = STEPS.map(() => []);
  for (let guard = 0; !finished(s); guard++) {
    if (guard > 200) throw new Error(`stuck in ${stepNow(s).name}`);
    s = next(s, cell);
    if (s.stage === 'busy') seen[s.index]!.push(...s.batch!.events);
  }
  return { s, seen };
}

const upTo = (index: number, stage: string): Tutor => {
  let s = begin();
  for (let i = 0; !(s.index === index && s.stage === stage); i++) {
    if (i > 200) throw new Error('never there');
    s = next(s, 31);
  }
  return s;
};

const kinds = (events: GameEvent[]) => events.map((e) => e.type);

describe('the script', () => {
  it('teaches what each step promises', () => {
    const { s, seen } = playThrough(33);
    expect(seen.map(kinds)).toEqual([
      [],
      ['rolled', 'moved', 'slid', 'turn'],
      ['rolled', 'moved', 'turn'],
      ['placed'],
      ['rolled', 'moved', 'trapped', 'bonus'],
      ['rolled', 'moved', 'trapped', 'bonus'],
      ['rolled', 'moved', 'captured', 'bonus'],
      ['rolled', 'moved', 'reached_home', 'won'],
    ]);
    expect(seen[1]).toContainEqual({ type: 'slid', seat: YOU, token: 0, kind: 'ladder', from: 2, to: 9 });
    expect(seen[4]).toContainEqual({ type: 'trapped', seat: RIVAL, token: 0, cell: 33, owner: YOU, kind: 'home' });
    expect(seen[5]).toContainEqual({ type: 'trapped', seat: YOU, token: 0, cell: 7, owner: RIVAL, kind: 'home' });
    expect(s.game.view.winners).toEqual([YOU]);
  });

  it('springs the trap wherever the learner hides it', () => {
    const at = STEPS.findIndex((x) => x.kind === 'watch');
    for (const spot of LAYOUT.placeable) {
      const planted = plant(newGame([YOU, RIVAL]), [{ seat: YOU, cell: spot }]).game;
      let s: Tutor = { ...begin(), index: at, stage: 'watch', game: STEPS[at]!.start(planted) };
      checkView(s.game.view);
      s = reduce(reduce(s, { type: 'rival' }), { type: 'batchDone', seq: s.seq + 1 });
      s = reduce(s, { type: 'rival' });
      expect(s.batch!.events).toContainEqual({ type: 'trapped', seat: RIVAL, token: 0, cell: spot, owner: YOU, kind: 'home' });
    }
  });

  it('dodges a real snake, and ends with a move that has no choice', () => {
    const rolled = roll(STEPS[2]!.start(newGame([YOU, RIVAL])), 3).game;
    expect(kinds(play(rolled, { token: 0 }).events)).toEqual(['moved', 'slid', 'turn']);
    expect(kinds(play(rolled, { token: 1 }).events)).toEqual(['moved', 'turn']);
    expect(legalMoves([56, 53], 3)).toEqual([{ token: 1 }]);
    expect(autoMoveOf(upTo(7, 'pick'))).toEqual({ token: 1 });
  });
});

describe('the tutor', () => {
  it('answers a wrong tap and goes nowhere', () => {
    const s = upTo(1, 'pick');
    const t = send(s, { type: 'wrongTap' });
    expect(t.hint).toBeTruthy();
    expect([t.index, t.stage, t.game]).toEqual([s.index, s.stage, s.game]);
    expect(lineOf(t).text).toBe(t.hint);
  });

  it('does not let the snake bite, but shows it', () => {
    let s = upTo(2, 'pick');
    expect(markOf(s)).toBe(12);
    s = send(s, { type: 'move', move: { token: 0 } });
    expect([s.stage, s.hint]).toEqual(['pick', 'That one slides down the snake. Tap the other.']);
    expect(pointsOf(s)).toEqual([{ token: 1 }]);
  });

  it('never marks a trap', () => {
    for (const i of [4, 5]) expect(markOf(upTo(i, 'done'))).toBeNull();
  });

  it('goes back and replays from the same position, at any stage', () => {
    for (let i = 1; i < STEPS.length; i++) {
      const s = upTo(i, 'done');
      const again = send(s, { type: 'replay' });
      expect([again.index, again.batch]).toEqual([i, null]);
      expect(again.game).toBe(s.starts[i]);
      const back = send(s, { type: 'back' });
      expect(back.index).toBe(i - 1);
      expect(back.game).toBe(s.starts[i - 1]);
    }
    expect(send(begin(), { type: 'back' }).index).toBe(0);
    expect(send(upTo(7, 'done'), { type: 'restart' }).index).toBe(0);
  });

  it('ignores a batch that ends after its step was left', () => {
    const busy = send(upTo(1, 'roll'), { type: 'roll' });
    const left = send(busy, { type: 'back' });
    expect(reduce(left, { type: 'batchDone', seq: busy.seq })).toBe(left);
  });
});
