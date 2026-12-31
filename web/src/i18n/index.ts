// English texts are the keys, so the source stays readable and a missing
// translation shows English. The language is loaded before the app starts and
// a change reloads the page, so `t` is an ordinary function.

export const LANGUAGES = { en: 'English', hi: 'हिन्दी', mr: 'मराठी', gu: 'ગુજરાતી' } as const;
export type Language = keyof typeof LANGUAGES;
export type Dictionary = Record<string, string>;

const KEY = 'trap-ludo.language';
const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ default: Dictionary }>> = {
  hi: () => import('./hi'),
  mr: () => import('./mr'),
  gu: () => import('./gu'),
};

let dictionary: Dictionary = {};

const isLanguage = (value: string | null): value is Language => value !== null && Object.hasOwn(LANGUAGES, value);

export function language(): Language {
  try {
    const saved = localStorage.getItem(KEY);
    return isLanguage(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

/** Call once, before anything that uses `t` is imported. */
export async function loadLanguage(): Promise<void> {
  const chosen = language();
  if (chosen === 'en') return;
  try {
    dictionary = (await LOADERS[chosen]()).default;
    document.documentElement.lang = chosen;
  } catch {
    // Offline before the file was ever loaded: stay in English.
  }
}

export function setLanguage(next: Language): void {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return;
  }
  location.reload();
}

/**
 * `t('Pass the phone to {name}', { name })`. Always whole sentences, never
 * glued parts. For counts use two calls: one text for 1 and one for the rest.
 */
export function t(text: string, values: Record<string, string | number> = {}): string {
  return (dictionary[text] ?? text).replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));
}
