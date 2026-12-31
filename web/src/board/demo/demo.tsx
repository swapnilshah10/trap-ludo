// Development page for the board: npx vite --port 5191, then /src/board/demo/demo.html
// ?state=play|moving|placing|full|empty  &me=0..3  &play=<event button>
import '@fontsource/rozha-one';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/700.css';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { GameEvent, GameView } from '../../net/protocol';
import { Board, Dice, Emblem, type EventBatch, sound } from '../index';
import { NAMES, STATES } from './samples';

const q = new URLSearchParams(location.search);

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
      { type: 'moved', seat: 0, token: 0, die: 0, from: 17, to: 20 },
      { type: 'trapped', seat: 0, token: 0, cell: 20, owner: 1 },
      { type: 'markers_removed', ids: [3, 4, 5] },
      { type: 'bonus', seat: 0, reason: 'trapped' },
    ],
    view: { ...withToken(v, 0, 0, -1), markers: v.markers.filter((m) => m.owner !== 1) },
  }),
  double: (v) => ({
    events: [
      { type: 'moved', seat: 0, token: 0, die: 0, from: 28, to: 31 },
      { type: 'bluffed', seat: 0, token: 0, cell: 31, owner: 3 },
      { type: 'trapped', seat: 0, token: 0, cell: 31, owner: 1 },
      { type: 'trapped', seat: 0, token: 0, cell: 31, owner: 2 },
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
  win: (v) => ({ events: [{ type: 'won', seat: 0 }], view: { ...v, phase: 'over', ranking: [0, 1, 2, 3] } }),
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
            cells, real: cells[1] ?? null, seat: me,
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
style.textContent = `body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--font-text)}
#stage{width:min(100vw,calc(100dvh - 40px));margin:0 auto}section{padding:16px 12px}#moods{display:flex;flex-wrap:wrap;gap:8px}
@media(min-width:900px){main{display:flex;align-items:start}#stage{margin:20px;flex:none;width:min(60vw,calc(100dvh - 40px))}}`;
document.head.append(style);
createRoot(document.getElementById('root')!).render(<StrictMode><Demo /></StrictMode>);
