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

// Tips of the first games: how many games were started, and which tips were shown.
export const tipsKept = {
  get: (): { games: number; seen: string[] } => read('tips', { games: 0, seen: [] }),
  save: (kept: { games: number; seen: string[] }): void => write('tips', kept),
};

export interface Settings {
  vibrate: boolean; // on your turn and in a trap
  pops: boolean; // stickers and chat bubbles on the table
}
export const savedSettings = {
  get: (): Settings => ({ vibrate: true, pops: true, ...read<Partial<Settings>>('settings', {}) }),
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
