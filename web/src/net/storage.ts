// Everything the browser remembers. Private windows may refuse storage, so
// every access is guarded and the game still works without it.
const PREFIX = 'trapludo.';
const MAX_ROOMS = 6;

function read<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(name: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch {
    // Storage is full or blocked.
  }
}

type SavedRoom = { code: string; key: string };

export const roomKeys = {
  get: (code: string): string | null =>
    read<SavedRoom[]>('rooms', []).find((r) => r.code === code)?.key ?? null,
  save(code: string, key: string): void {
    const others = read<SavedRoom[]>('rooms', []).filter((r) => r.code !== code);
    write('rooms', [{ code, key }, ...others].slice(0, MAX_ROOMS));
  },
  drop(code: string): void {
    write('rooms', read<SavedRoom[]>('rooms', []).filter((r) => r.code !== code));
  },
};

export const savedName = {
  get: (): string => read('name', ''),
  save: (name: string): void => write('name', name),
};

const today = (): string => new Date().toDateString();

export const helpShown = {
  isToday: (): boolean => read('help', '') === today(),
  mark: (): void => write('help', today()),
};

// Whether this tab is in the middle of a daily run.
export const dailyRunning = {
  get: (): boolean => { try { return sessionStorage.getItem('trapludo.daily') !== null; } catch { return false; } },
  set: (on: boolean): void => {
    try { if (on) sessionStorage.setItem('trapludo.daily', '1'); else sessionStorage.removeItem('trapludo.daily'); } catch { /* private window */ }
  },
};

// Tips of the first games: how many games were started, and which tips were shown.
export const tipsKept = {
  get: (): { games: number; seen: string[] } => read('tips', { games: 0, seen: [] }),
  save: (kept: { games: number; seen: string[] }): void => write('tips', kept),
};

export interface Settings {
  vibrate: boolean; // on your turn and in a trap
  autoRoll: boolean; // the die rolls by itself on your turn
  pops: boolean; // stickers and chat bubbles on the table
}
export const savedSettings = {
  get: (): Settings => ({ vibrate: true, autoRoll: false, pops: true, ...read<Partial<Settings>>('settings', {}) }),
  save: (s: Settings): void => write('settings', s),
};

// Muted seats of the current room, on this device only.
export const savedMutes = {
  get: (code: string): number[] => {
    const kept = read<{ code: string; seats: number[] } | null>('mutes', null);
    return kept?.code === code ? kept.seats : [];
  },
  save: (code: string, seats: number[]): void => write('mutes', { code, seats }),
};

export type ThemeChoice = 'auto' | 'light' | 'dark';
// public/theme.js reads the same entry before the first paint.
export const savedTheme = {
  get: (): ThemeChoice => {
    const kept = read<unknown>('theme', 'auto');
    return kept === 'light' || kept === 'dark' ? kept : 'auto';
  },
  save: (choice: ThemeChoice): void => write('theme', choice),
};

// The install hint: at most three times, never twice in a row, and never again
// after a "no".
const HINTS = 3;
interface InstallKept { games: number; shown: number; off: boolean }
const readInstall = (): InstallKept => ({ games: 0, shown: 0, off: false, ...read<Partial<InstallKept>>('install', {}) });
export const installKept = {
  finished: (): void => write('install', { ...readInstall(), games: readInstall().games + 1 }),
  due: (): boolean => { const k = readInstall(); return !k.off && k.shown < HINTS && k.games % 2 === 1; },
  shown: (): void => write('install', { ...readInstall(), shown: readInstall().shown + 1 }),
  stop: (): void => write('install', { ...readInstall(), off: true }),
};
