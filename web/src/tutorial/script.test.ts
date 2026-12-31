// The lesson against docs/RULES.md. The rules are written out again here, by
// hand, so that a slip in referee.ts cannot hide itself.
import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../net/protocol';
import { LAYOUT, legalMoves, newGame, plant, play, roll } from './referee';
import { RIVAL, STEPS, YOU } from './steps';
import { type Action, type Tutor, begin, finished, lineOf, markOf, pointsOf, reduce, stepNow } from './tutor';

const HEADS: Record<number, number> = { 12: 5 };
const FEET: Record<number, number> = { 2: 9 };
const FLAG_SPOTS = [5, 7, 9, 11];
const side = (cell: number) => Math.floor(cell / 13) * 13;
const cellAt = (seat: number, p: number) => (p < 0 || p > 50 ? null : (13 * seat + p) % 52);

function checkView(v: GameView) {
  expect(v.layout).toEqual({
    ladders: [[2, 9], [15, 22], [28, 35], [41, 48]],
    snakes: [[12, 5], [25, 18], [38, 31], [51, 44]],
    safe: [0, 8, 13, 21, 26, 34, 39, 47],
    placeable: [0, 13, 26, 39].flatMap((s) => FLAG_SPOTS.map((o) => s + o)),
  });
  expect(v.seats.map((s) => s.seat)).toEqual([0, 2]); // two players sit on seats 0 and 2
  const on = new Map<number, number>();
  for (const { seat, tokens } of v.seats) for (const p of tokens) {
    expect(p).toBeGreaterThanOrEqual(-1);
    expect(p).toBeLessThanOrEqual(56);
    const cell = cellAt(seat, p);
    if (cell === null) continue;
    const offset = cell % 13;
    expect(offset in HEADS || offset in FEET, `a token rests on a slide at ${cell}`).toBe(false);
    expect(v.markers.some((m) => m.owner !== seat && m.cell === cell), `a token rests on a rival flag at ${cell}`).toBe(false);
    if (offset !== 0 && offset !== 8) {
      expect(on.get(cell) ?? seat, `rivals share the open cell ${cell}`).toBe(seat);
      on.set(cell, seat);
    }
  }
  for (const m of v.markers) {
    expect(FLAG_SPOTS).toContain(m.cell % 13);
    expect(m.real === null).toBe(m.owner !== YOU); // rivals' secrets never reach the screen
    expect(m.kind).toBe(m.real ? 'home' : null);
  }
  expect(v.markers.filter((m) => m.owner === YOU && m.real).length).toBeLessThanOrEqual(1);
  expect([v.options, v.frozen]).toEqual([{ length: 'normal', teams: false, traps: 'classic' }, []]);
  expect(v.dice !== null).toBe(v.phase === 'moving');
  const rolls = v.rolls_used;
  expect(rolls >= (v.phase === 'moving' ? 1 : 0) && rolls <= 3).toBe(true);
  const tokens = v.seats.find((s) => s.seat === v.turn)!.tokens;
  const legal = v.dice === null ? [] : [0, 1].flatMap((token) => [0, 1].filter((die) => {
    if (die === 1 && v.dice![0] === v.dice![1]) return false;
    const pips = v.dice![die]!;
    const p = tokens[token]!;
    return p === -1 ? pips === 1 || pips === 6 : p !== 56 && p + pips <= 56;
  }).map((die) => ({ token, die })));
  expect(v.legal).toEqual(legal);
}

/** Works out by hand what a move must do, and compares. */
function checkMove(before: GameView, after: GameView, events: GameEvent[], realRivalFlag: number) {
  const moved = events[0]!;
  if (moved.type !== 'moved') throw new Error('not a move');
  const { seat, token, die, from, to } = moved;
  const pips = before.dice![die]!;
  expect(before.legal).toContainEqual({ token, die });
  expect(before.turn).toBe(seat);
  expect(to).toBe(from === -1 ? 0 : from + pips);
  let end = to;
  const cell1 = cellAt(seat, to);
  const slide = cell1 === null ? undefined : HEADS[cell1 % 13] ?? FEET[cell1 % 13];
  if (slide !== undefined) end = to + slide - (cell1! % 13);
  expect(events.filter((e) => e.type === 'slid').map((e) => e.type === 'slid' && [e.from, e.to])).toEqual(end === to ? [] : [[to, end]]);
  const cell = cellAt(seat, end);
  const hit = before.markers.filter((m) => m.owner !== seat && m.cell === cell);
  const real = hit.filter((m) => m.real ?? m.cell === realRivalFlag);
  expect(events.filter((e) => e.type === 'trapped')).toHaveLength(real.length);
  expect(events.filter((e) => e.type === 'bluffed')).toHaveLength(hit.length - real.length);
  const left = before.markers.filter((m) => !hit.includes(m) && !real.some((r) => r.owner === m.owner));
  expect(after.markers).toEqual(left);
  const mine = after.seats.find((s) => s.seat === seat)!.tokens;
  expect(mine[token]).toBe(real.length ? -1 : end);
  const rival = before.seats.find((s) => s.seat !== seat)!;
  const knocked = rival.tokens.filter((p) => !real.length && cell !== null && cell % 13 !== 0 && cell % 13 !== 8 && cellAt(rival.seat, p) === cell);
  expect(events.filter((e) => e.type === 'captured')).toHaveLength(knocked.length);
  const won = mine.every((p) => p === 56);
  const bonus = pips === 6 || knocked.length > 0 || end === 56 || real.length > 0;
  const last = events.at(-1)!.type;
  expect(last).toBe(won ? 'won' : bonus && before.rolls_used < 3 ? 'bonus' : 'turn');
}

const send = (s: Tutor, a: Action): Tutor => {
  const next = reduce(s, a);
  checkView(next.game.view);
  if (next.batch && next.batch !== s.batch) {
    expect(next.batch.view).toBe(next.game.view);
    if (next.batch.events[0]!.type === 'moved') checkMove(s.game.view, next.game.view, next.batch.events, 44);
  }
  const { title, text } = lineOf(next);
  expect(title.length).toBeLessThanOrEqual(30);
  expect(text.length).toBeLessThanOrEqual(76);
  return next;
};
const settle = (s: Tutor) => send(s, { type: 'batchDone', seq: s.seq });

/** Does what the arrows say until the lesson ends. */
function playThrough(cells: number[], real: number, flagDie: number) {
  let s = begin();
  checkView(s.game.view);
  const seen: GameEvent[][] = STEPS.map(() => []);
  for (let guard = 0; !finished(s); guard++) {
    if (guard > 200) throw new Error(`stuck in ${stepNow(s).name}`);
    const step = stepNow(s);
    if (s.stage === 'busy') s = settle(s);
    else if (s.stage === 'watch') s = send(s, { type: 'rival' });
    else if (s.stage === 'done') s = send(s, { type: 'next' });
    else if (s.stage === 'roll') s = send(s, { type: 'roll' });
    else if (s.stage === 'place') {
      const cell = cells[s.choice.cells.length];
      s = cell !== undefined ? send(s, { type: 'cell', cell }) : s.choice.real === null ? send(s, { type: 'cell', cell: real }) : send(s, { type: 'plant' });
    } else {
      const [p] = pointsOf(s);
      if (p === 'die0' || p === 'die1') s = send(s, { type: 'die', die: step.kind === 'play' && step.want === null ? flagDie : Number(p.slice(3)) });
      else if (typeof p === 'object' && 'token' in p) s = send(s, { type: 'move', move: { token: p.token, die: s.die! } });
      else throw new Error('nothing to do');
    }
    if (s.stage === 'busy') seen[s.index]!.push(...s.batch!.events);
  }
  return { s, seen };
}

const kinds = (events: GameEvent[]) => events.map((e) => e.type);

describe('the script', () => {
  it('teaches what each step promises', () => {
    const { s, seen } = playThrough([33, 9, 44], 33, 0);
    const turn = 'turn';
    expect(seen.map(kinds)).toEqual([
      [],
      ['rolled', 'moved', 'slid', turn],
      ['rolled', 'moved', turn],
      ['placed'],
      ['rolled', 'moved', 'trapped', 'markers_removed', 'bonus'],
      ['rolled', 'moved', 'bluffed', 'markers_removed', turn],
      ['rolled', 'moved', 'captured', 'bonus'],
      ['rolled', 'moved', 'bonus'],
      ['rolled', 'moved', 'reached_home', 'won'],
    ]);
    expect(seen[1]).toContainEqual({ type: 'slid', seat: YOU, token: 0, kind: 'ladder', from: 2, to: 9 });
    expect(seen[4]).toContainEqual({ type: 'trapped', seat: RIVAL, token: 0, cell: 33, owner: YOU, kind: 'home' });
    expect(s.game.view.phase).toBe('over');
    expect(s.game.view.ranking).toEqual([YOU, RIVAL]);
    expect(s.game.view.winners).toEqual([YOU]);
  });

  it('lets the learner walk past the flag', () => {
    const { seen } = playThrough([7, 22, 44], 22, 1); // on the cells of Milo's flags, too
    expect(kinds(seen[5]!)).toEqual(['rolled', 'moved', 'turn']);
  });

  it('springs the real trap wherever the learner hides it', () => {
    const spots = LAYOUT.placeable;
    for (let r = 0; r < spots.length; r++) for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) {
      if (a === r || b === r) continue;
      let s = begin();
      const at = STEPS.findIndex((x) => x.kind === 'watch');
      const planted = plant(newGame([YOU, RIVAL]), [{ seat: YOU, cells: [spots[a]!, spots[r]!, spots[b]!], real: spots[r]! }], YOU).game;
      s = { ...s, index: at, stage: 'watch', game: STEPS[at]!.start(planted) };
      checkView(s.game.view);
      s = reduce(reduce(s, { type: 'rival' }), { type: 'batchDone', seq: s.seq + 1 });
      const before = s.game.view;
      s = reduce(s, { type: 'rival' });
      const trapped = s.batch!.events.find((e) => e.type === 'trapped');
      if (trapped?.type !== 'trapped' || trapped.cell !== spots[r]) throw new Error(`no trap for ${spots[a]},${spots[r]},${spots[b]}`);
      checkMove(before, s.game.view, s.batch!.events, 44);
    }
  });

  it('shows the numbers and cells that the words name', () => {
    for (const step of STEPS) {
      if (step.kind !== 'play') continue;
      const lines = [step.roll, step.pick, step.other, step.move(step.want ?? 0), step.done(step.want ?? 0)];
      // The die to tap is named before the tap; with only one usable die, the roll line names it.
      const before = [step.roll, step.pick].map((l) => `${l.title} ${l.text}`).join(' ');
      if (step.want !== null) expect(before).toContain(String(step.dice[step.want]));
      expect(lines.every((l) => l === undefined || l.title !== '')).toBe(true);
    }
    // The 3 in the snake step really does reach the head, and the 5 a plain cell.
    const game = STEPS[2]!.start(newGame([0, 2]));
    const rolled = roll(game, [3, 5]).game;
    expect(kinds(play(rolled, { token: 0, die: 0 }).events)).toEqual(['moved', 'slid', 'turn']);
    expect(kinds(play(rolled, { token: 0, die: 1 }).events)).toEqual(['moved', 'turn']);
    expect(legalMoves([56, 53], [5, 3])).toEqual([{ token: 1, die: 1 }]);
    expect(side(20)).toBe(side(24)); // Milo stands 4 steps ahead of token 20, on the same side
  });
});

describe('the flags on the board', () => {
  it('are only those a step needs', () => {
    const { s } = playThrough([33, 9, 44], 33, 0);
    const owners = s.starts.map((g) => [...new Set(g.view.markers.map((m) => m.owner))]);
    expect(owners).toEqual([[], [], [], [], [YOU], [RIVAL], [], [], []]);
  });

  it('always include the real one: it goes only together with the rest', () => {
    const { s } = playThrough([33, 9, 44], 33, 0);
    for (const g of s.starts) for (const seat of [YOU, RIVAL]) {
      const flags = g.view.markers.filter((m) => m.owner === seat);
      expect(flags.filter((m) => g.traps.includes(m.id))).toHaveLength(flags.length ? 1 : 0);
    }
  });
});

describe('the tutor', () => {
  const upTo = (index: number, stage: string): Tutor => {
    let s = begin();
    for (let i = 0; !(s.index === index && s.stage === stage); i++) {
      if (i > 200) throw new Error('never there');
      const p = pointsOf(s)[0];
      s = s.stage === 'busy' ? settle(s) : s.stage === 'watch' ? send(s, { type: 'rival' })
        : s.stage === 'done' ? send(s, { type: 'next' }) : s.stage === 'roll' ? send(s, { type: 'roll' })
        : s.stage === 'place' ? (s.choice.cells.length < 3 ? send(s, { type: 'cell', cell: [31, 35, 44][s.choice.cells.length]! }) : s.choice.real === null ? send(s, { type: 'cell', cell: 31 }) : send(s, { type: 'plant' }))
        : typeof p === 'object' && 'token' in p ? send(s, { type: 'move', move: { token: p.token, die: s.die! } })
        : send(s, { type: 'die', die: p === 'die1' ? 1 : 0 });
    }
    return s;
  };

  it('answers a wrong tap and goes nowhere', () => {
    for (let i = 0; i < STEPS.length; i++) {
      const step = STEPS[i]!;
      if (step.kind === 'play') for (const stage of ['roll', 'pick']) {
        const s = upTo(i, stage);
        const t = send(s, { type: 'wrongTap' });
        expect(t.hint).toBeTruthy();
        expect([t.index, t.stage, t.game]).toEqual([s.index, s.stage, s.game]);
        expect(lineOf(t).text).toBe(t.hint);
      }
    }
  });

  it('does not let the snake bite, but shows it', () => {
    let s = upTo(2, 'pick');
    expect(markOf(s)).toBe(12);
    s = send(s, { type: 'die', die: 0 });
    expect(s.die).toBe(0);
    s = send(s, { type: 'move', move: { token: 0, die: 0 } });
    expect([s.stage, s.hint]).toEqual(['pick', 'Not with this die. Tap the 5 first.']);
    expect(pointsOf(s)).toEqual(['die1']);
  });

  it('goes back and replays from the same position, at any stage', () => {
    for (let i = 1; i < STEPS.length; i++) {
      const s = upTo(i, 'done');
      const again = send(s, { type: 'replay' });
      expect(again.index).toBe(i);
      expect(again.game).toBe(s.starts[i]);
      expect(again.batch).toBeNull();
      const back = send(s, { type: 'back' });
      expect(back.index).toBe(i - 1);
      expect(back.game).toBe(s.starts[i - 1]);
    }
    expect(send(begin(), { type: 'back' }).index).toBe(0);
    expect(send(upTo(8, 'done'), { type: 'restart' }).index).toBe(0);
  });

  it('ignores a batch that ends after its step was left', () => {
    const busy = send(upTo(1, 'roll'), { type: 'roll' });
    const left = send(busy, { type: 'back' });
    expect(reduce(left, { type: 'batchDone', seq: busy.seq })).toBe(left);
  });
});
