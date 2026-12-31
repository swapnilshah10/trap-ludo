// Development page for the board: npx vite --port 5191, then /src/board/demo/demo.html
// ?state=play|moving|placing|full|empty  &me=0..3  &play=<event button>  &cell=<trap cell>  &theme=dark
import '@fontsource-variable/fredoka';
import '@fontsource-variable/figtree';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { GameEvent, GameView, TrapKind } from '../../net/protocol';
import { Board, Dice, Emblem, type EventBatch, TrapIcon, sound } from '../index';
import { EmblemArt, Mask, Silhouette } from '../Emblem';
import { NAMES, STATES } from './samples';

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'light';

const KIND = (q.get('kind') ?? 'home') as TrapKind;
const TRAP_CELL = Number(q.get('cell') ?? 20);

const BATCHES: Record<string, (v: GameView) => { events: GameEvent[]; view: GameView }> = {
  move: (v) => ({
    events: [{ type: 'moved', seat: 0, token: 0, die: 0, from: 16, to: 21 }],
    view: withToken(v, 0, 0, 21),
  }),
  ladder: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 11, to: 15 },
      { type: 'slid', seat: 0, token: 0, kind: 'ladder', from: 15, to: 22 },
    ],
    view: withToken(v, 0, 0, 22),
  }),
  snake: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 9, to: 12 },
      { type: 'slid', seat: 0, token: 0, kind: 'snake', from: 12, to: 5 },
    ],
    view: withToken(v, 0, 0, 5),
  }),
  bluff: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 29, to: 33 },
      { type: 'bluffed', seat: 0, token: 0, cell: 33, owner: 3 },
      { type: 'markers_removed', ids: [10] },
    ],
    view: { ...withToken(v, 0, 0, 33), markers: v.markers.filter((m) => m.id !== 10) },
  }),
  trap: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: Math.max(0, TRAP_CELL - 3), to: TRAP_CELL },
      { type: 'trapped', seat: 0, token: 0, cell: TRAP_CELL, owner: 1, kind: KIND },
      { type: 'markers_removed', ids: [3, 4, 5] },
      { type: 'bonus', seat: 0, reason: 'trapped' },
    ],
    view: { ...withToken(v, 0, 0, -1), markers: v.markers.filter((m) => m.owner !== 1) },
  }),
  freeze: (v) => ({
    events: [{ type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 }, { type: 'trapped', seat: 0, token: 0, cell: 20, owner: 1, kind: 'freeze' }, { type: 'markers_removed', ids: [3, 4, 5] }],
    view: { ...withToken(v, 0, 0, 20), frozen: [0], markers: v.markers.filter((m) => m.owner !== 1) },
  }),
  swap: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 }, { type: 'trapped', seat: 0, token: 0, cell: 20, owner: 1, kind: 'swap' }, { type: 'markers_removed', ids: [3, 4, 5] },
      { type: 'swapped', seat: 0, token: 0, from: 20, to: 18, owner: 1, owner_token: 1, owner_from: 5, owner_to: 7 },
    ],
    view: { ...withToken(withToken(v, 0, 0, 18), 1, 1, 7), markers: v.markers.filter((m) => m.owner !== 1) },
  }),
  steal: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 }, { type: 'trapped', seat: 0, token: 0, cell: 20, owner: 1, kind: 'steal' }, { type: 'markers_removed', ids: [3, 4, 5] },
      { type: 'stolen', seat: 0, by: 1 }, { type: 'turn', seat: 1 },
    ],
    view: { ...withToken(v, 0, 0, 20), turn: 1, markers: v.markers.filter((m) => m.owner !== 1) },
  }),
  skip: (v) => ({ events: [{ type: 'skipped', seat: 3 }], view: { ...v, frozen: [] } }),
  time: (v) => ({ events: [{ type: 'time_up' }], view: v }),
  double: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 28, to: 31 },
      { type: 'bluffed', seat: 0, token: 0, cell: 31, owner: 3 },
      { type: 'trapped', seat: 0, token: 0, cell: 31, owner: 1, kind: KIND },
      { type: 'trapped', seat: 0, token: 0, cell: 31, owner: 2, kind: KIND },
      { type: 'markers_removed', ids: [3, 4, 5, 6, 7, 8, 9] },
    ],
    view: { ...withToken(v, 0, 0, -1), markers: v.markers.filter((m) => m.id < 3 || m.id > 9) },
  }),
  capture: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 36, to: 42 },
      { type: 'captured', by: 0, seat: 3, token: 0, cell: 42 },
    ],
    view: withToken(withToken(v, 0, 0, 42), 3, 0, -1),
  }),
  home: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 53, to: 56 },
      { type: 'reached_home', seat: 0, token: 0 },
    ],
    view: withToken(v, 0, 0, 56),
  }),
  win: (v) => ({ events: [{ type: 'won', seat: 0, seats: v.options.teams ? [0, 2] : [0] }], view: { ...v, phase: 'over', ranking: [0, 1, 2, 3] } }),
};

function withToken(v: GameView, seat: number, token: number, progress: number): GameView {
  return {
    ...v,
    seats: v.seats.map((s) => (s.seat === seat
      ? { ...s, tokens: s.tokens.map((t, i) => (i === token ? progress : t)) as [number, number] } : s)),
  };
}

function Demo() {
  const state = q.get('state') ?? 'play';
  const [view, setView] = useState<GameView>(STATES[state] ?? STATES.play);
  const [batch, setBatch] = useState<EventBatch | null>(null);
  const [die, setDie] = useState<number | null>(state.endsWith('oving') ? Number(q.get('die') ?? 0) : null);
  const [cells, setCells] = useState<number[]>(state.endsWith('lacing') ? [5, 20, 31] : []);
  const [log, setLog] = useState('');
  const [seq, setSeq] = useState(1);
  const [dice, setDice] = useState<[number, number] | null>(view.dice);
  const me = q.has('me') ? Number(q.get('me')) : 0;
  const play = (name: string) => {
    sound.unlock();
    setBatch({ seq, ...BATCHES[name](view) });
    setSeq(seq + 1);
  };
  return (
    <main>
      <div id="stage">
        <Board
          view={view} batch={batch} me={me} names={NAMES}
          onBatchDone={(s) => { setLog(`done ${s}`); if (batch) setView(batch.view); setBatch(null); }}
          moving={state.endsWith('oving') ? { die, onMove: (m) => setLog(`move ${m.token} ${m.die}`) } : null}
          placing={state.endsWith('lacing') ? {
            cells, real: cells[1] ?? null, seat: me, trap: view.options.traps === 'mixed' ? KIND : undefined,
            onTapCell: (c) => { setLog(`cell ${c}`); setCells(cells.includes(c) ? cells.filter((x) => x !== c) : [...cells, c].slice(-3)); },
          } : null}
        />
      </div>
      <section>
        <Dice
          dice={dice} seat={me} canRoll={dice === null || !state.endsWith('oving')} selected={die}
          usable={dice ? [true, dice[0] !== dice[1] && q.get('off') === null] : [false, false]} onSelect={setDie}
          onRoll={() => { sound.unlock(); setDie(null); setDice(null); setTimeout(() => setDice([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 250); }}
        />
        <p id="buttons">{Object.keys(BATCHES).map((k) => <button key={k} id={`b-${k}`} onClick={() => play(k)}>{k}</button>)}
          <button onClick={() => sound.setEnabled(!sound.isEnabled())}>sound</button> <output>{log}</output></p>
        <p id="moods">{(['calm', 'laugh', 'sad'] as const).flatMap((m) => [0, 1, 2, 3].map((s) => <Emblem key={m + s} seat={s} mood={m} size={62} />))}</p>
      </section>
    </main>
  );
}

const style = document.createElement('style');
style.textContent = `#cast{padding:16px;background:var(--bg);width:max-content!important;display:block!important}#cast p{display:flex;gap:16px;margin:0 0 14px}body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-text)}
#stage{width:min(100vw,calc(100dvh - 40px));margin:0 auto}section{padding:16px 12px}#moods{display:flex;flex-wrap:wrap;gap:8px}
@media(min-width:900px){main{display:flex;align-items:start}#stage{margin:20px;flex:none;width:min(60vw,calc(100dvh - 40px))}}`;
document.head.append(style);

/** ?state=icons: the trap types, large and small. */
const Icons = () => (
  <main id="cast">
    {[120, 48, 28, 18].map((size) => <p key={size}>{(['home', 'freeze', 'swap', 'steal'] as const).map((k) => <TrapIcon key={k} kind={k} size={size} />)}</p>)}
    <p>{[0, 1, 2, 3].map((s) => <svg key={s} width="120" height="120" viewBox="-24 -24 48 48"><EmblemArt seat={s} mood="laugh" /><Mask seat={s} /></svg>)}</p>
  </main>
);

/** ?state=cast: every character in every mood, large and small, and as a plain outline. */
function Cast() {
  const moods = ['calm', 'laugh', 'sad'] as const;
  return (
    <main id="cast">
      {moods.map((m) => <p key={m}>{[0, 1, 2, 3].map((s) => <Emblem key={s} seat={s} mood={m} size={160} />)}</p>)}
      {[48, 20].map((size) => <p key={size}>{moods.flatMap((m) => [0, 1, 2, 3].map((s) => <Emblem key={m + s} seat={s} mood={m} size={size} />))}</p>)}
      <p>{[0, 1, 2, 3].map((s) => <svg key={s} width="20" height="20" viewBox="-24 -24 48 48" fill="var(--text)"><Silhouette seat={s} /></svg>)}</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode>{q.get('state') === 'cast' ? <Cast /> : q.get('state') === 'icons' ? <Icons /> : <Demo />}</StrictMode>);
