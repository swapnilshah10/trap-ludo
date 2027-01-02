// Small synthesised effects. Nothing is created before unlock(), which must run
// inside a user gesture. The on/off choice is kept in localStorage.
const KEY = 'trap-ludo.sound';

type Name = 'tap' | 'roll' | 'step' | 'snake' | 'ladder' | 'snap' | 'laugh' | 'capture' | 'home' | 'plant' | 'win'
  | 'ice' | 'swap' | 'pass' | 'steal' | 'loot' | 'skip' | 'time';

// The same effect is not started again within this time (ms).
const GAP: Partial<Record<Name, number>> = { roll: 900, win: 3000, step: 40 };

let on = true;
try {
  on = localStorage.getItem(KEY) !== 'off';
} catch { /* storage is blocked: keep the default */ }

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
const lastAt = new Map<Name, number>();
let held = false; // the host or a hidden tab asks for silence

interface Tone { f: number; to?: number; at?: number; len: number; type?: OscillatorType; vol?: number }

function tone(c: AudioContext, dest: AudioNode, { f, to = f, at = 0, len, type = 'triangle', vol = 0.3 }: Tone) {
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(dest);
  osc.start(t);
  osc.stop(t + len + 0.02);
  osc.onended = () => g.disconnect();
}

function hiss(c: AudioContext, dest: AudioNode, at: number, len: number, freq: number, vol: number, to = freq) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  const band = c.createBiquadFilter();
  const g = c.createGain();
  src.buffer = noise;
  src.loop = true;
  band.type = 'bandpass';
  band.frequency.setValueAtTime(freq, t);
  band.frequency.exponentialRampToValueAtTime(to, t + len);
  band.Q.value = 1.2;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(band).connect(g).connect(dest);
  src.start(t);
  src.stop(t + len);
  src.onended = () => g.disconnect();
}

const EFFECTS: Record<Name, (c: AudioContext, d: AudioNode) => void> = {
  tap: (c, d) => tone(c, d, { f: 520, to: 380, len: 0.05, vol: 0.16 }),
  roll: (c, d) => [0, 0.08, 0.15, 0.24, 0.31, 0.42].forEach((at, i) => {
    hiss(c, d, at, 0.045, 1900 - i * 130, 0.5);
    tone(c, d, { f: 330 - i * 18, to: 190, at, len: 0.04, vol: 0.14, type: 'square' });
  }),
  step: (c, d) => { tone(c, d, { f: 640, to: 420, len: 0.055, vol: 0.2 }); hiss(c, d, 0, 0.025, 2400, 0.2); },
  snake: (c, d) => { tone(c, d, { f: 720, to: 130, len: 0.72, type: 'sawtooth', vol: 0.1 }); hiss(c, d, 0, 0.7, 5200, 0.22, 1800); },
  ladder: (c, d) => [392, 440, 523, 587, 659, 784].forEach((f, i) => tone(c, d, { f, at: i * 0.1, len: 0.14, vol: 0.2 })),
  snap: (c, d) => { hiss(c, d, 0.1, 0.12, 1500, 0.9); tone(c, d, { f: 190, to: 48, at: 0.1, len: 0.3, type: 'square', vol: 0.32 }); hiss(c, d, 0.13, 0.05, 4200, 0.5); },
  laugh: (c, d) => [0, 0.13, 0.26, 0.39, 0.52].forEach((at, i) => {
    tone(c, d, { f: 420 - i * 28, to: 250 - i * 14, at, len: 0.11, type: 'sawtooth', vol: 0.15 });
    tone(c, d, { f: 210 - i * 14, to: 130, at, len: 0.11, type: 'square', vol: 0.09 });
  }),
  capture: (c, d) => { hiss(c, d, 0, 0.1, 700, 0.8); tone(c, d, { f: 240, to: 70, len: 0.16, type: 'square', vol: 0.26 }); tone(c, d, { f: 300, to: 900, at: 0.12, len: 0.32, vol: 0.13 }); },
  home: (c, d) => [523, 659, 784].forEach((f, i) => tone(c, d, { f, at: i * 0.09, len: 0.22, vol: 0.22 })),
  plant: (c, d) => [0, 0.09, 0.18].forEach((at) => { hiss(c, d, at, 0.06, 600, 0.4); tone(c, d, { f: 170, to: 100, at, len: 0.07, vol: 0.24 }); }),
  // freezing over: glassy notes, a crackle and a small shiver
  ice: (c, d) => {
    [1760, 2093, 2637, 3136].forEach((f, i) => tone(c, d, { f, at: i * 0.06, len: 0.3, type: 'sine', vol: 0.12 }));
    [0, 0.05, 0.13, 0.18].forEach((at) => hiss(c, d, at, 0.03, 6000, 0.35));
    [0.38, 0.45, 0.52, 0.59, 0.66].forEach((at, i) => tone(c, d, { f: i % 2 ? 300 : 350, to: 280, at, len: 0.06, type: 'square', vol: 0.09 }));
  },
  // a slide whistle up and one down at the same time
  swap: (c, d) => { tone(c, d, { f: 330, to: 990, len: 0.42, vol: 0.2 }); tone(c, d, { f: 990, to: 330, len: 0.42, vol: 0.14 }); tone(c, d, { f: 660, at: 0.44, len: 0.1, vol: 0.2 }); },
  pass: (c, d) => { hiss(c, d, 0, 0.24, 700, 0.4, 2600); hiss(c, d, 0.2, 0.26, 2600, 0.4, 600); tone(c, d, { f: 480, to: 300, at: 0.46, len: 0.08, vol: 0.2 }); },
  // tiptoe, then a cheeky giggle
  steal: (c, d) => {
    [196, 233, 208, 247].forEach((f, i) => tone(c, d, { f, at: i * 0.09, len: 0.07, type: 'triangle', vol: 0.24 }));
    [0.4, 0.48, 0.56].forEach((at, i) => tone(c, d, { f: 520 - i * 40, to: 340, at, len: 0.07, type: 'sawtooth', vol: 0.12 }));
  },
  loot: (c, d) => { hiss(c, d, 0, 0.3, 500, 0.4, 3000); [0.34, 0.41].forEach((at) => { hiss(c, d, at, 0.04, 1900, 0.5); tone(c, d, { f: 330, to: 200, at, len: 0.05, type: 'square', vol: 0.13 }); }); },
  // teeth that chatter
  skip: (c, d) => [0, 0.06, 0.12, 0.18, 0.24, 0.3].forEach((at, i) => { hiss(c, d, at, 0.025, 3200, 0.35); tone(c, d, { f: i % 2 ? 260 : 310, at, len: 0.045, type: 'square', vol: 0.08 }); }),
  // two strokes of a small bell
  time: (c, d) => [0, 0.26].forEach((at) => { tone(c, d, { f: 1319, at, len: 0.5, type: 'sine', vol: 0.24 }); tone(c, d, { f: 3520, at, len: 0.2, type: 'sine', vol: 0.07 }); }),
  win: (c, d) => {
    // a bright run over a bouncing beat
    [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) =>
      tone(c, d, { f, at: i * 0.12, len: i === 7 ? 0.6 : 0.16, vol: 0.2 }));
    [0, 0.24, 0.36, 0.6, 0.84].forEach((at) => tone(c, d, { f: 150, to: 60, at, len: 0.14, vol: 0.34 }));
  },
};

export function playSound(name: Name) {
  if (!on || held || !ctx || !out || (typeof document !== 'undefined' && document.hidden)) return;
  const now = Date.now();
  if (now - (lastAt.get(name) ?? 0) < (GAP[name] ?? 0)) return;
  lastAt.set(name, now);
  try {
    if (ctx.state !== 'running') void ctx.resume();
    EFFECTS[name](ctx, out);
  } catch { /* sound is never worth an error */ }
}

export const sound = {
  setEnabled(next: boolean) {
    on = next;
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch { /* not remembered */ }
    if (out) out.gain.value = next ? 0.5 : 0;
  },
  isEnabled: () => on,
  hold(next: boolean) {
    held = next;
    if (ctx) void (next ? ctx.suspend() : ctx.resume()).catch(() => {});
  },
  /** Call from any tap or key press. Cheap to call often. */
  unlock() {
    if (typeof AudioContext === 'undefined') return;
    try {
      if (!ctx) {
        ctx = new AudioContext();
        out = ctx.createGain();
        out.gain.value = on ? 0.5 : 0;
        out.connect(ctx.destination);
      }
      if (ctx.state !== 'running' && !held) void ctx.resume().catch(() => {});
    } catch { /* stays silent */ }
  },
  tap: () => playSound('tap'),
  win: () => playSound('win'),
};
