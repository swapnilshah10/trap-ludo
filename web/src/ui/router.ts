// Addresses: /, /new/<mode>, /r/<code>, /how-to-play, /daily, /me and /privacy.
import { useSyncExternalStore } from 'react';
import { OFFLINE } from '../itch';

export type NewMode = 'friends' | 'local' | 'bot';
export type Route = { page: 'home' } | { page: 'new'; mode: NewMode } | { page: 'room'; code: string } | { page: 'guide' } | { page: 'me' } | { page: 'daily' } | { page: 'privacy' };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
// In the offline builds the address belongs to the host, so the screen is kept
// in the history entry.
let current: string = history.state?.path ?? '/';
window.addEventListener('popstate', (e) => { current = (e.state as { path?: string } | null)?.path ?? '/'; notify(); });

export function go(path: string, replace = false): void {
  if (OFFLINE) history[replace ? 'replaceState' : 'pushState']({ path }, '');
  else history[replace ? 'replaceState' : 'pushState'](null, '', path);
  current = path;
  window.scrollTo(0, 0);
  notify();
}

export function parseRoute(path: string): Route {
  const [, page, arg = ''] = path.split('/');
  if (page === 'r' && arg) return { page: 'room', code: decodeURIComponent(arg).toUpperCase() };
  if (page === 'new' && (arg === 'friends' || arg === 'local' || arg === 'bot')) return { page: 'new', mode: arg };
  if (page === 'how-to-play') return { page: 'guide' };
  if (page === 'me' || page === 'daily' || page === 'privacy') return { page };
  return { page: 'home' };
}

export function usePath(): string {
  return useSyncExternalStore(
    (f) => { listeners.add(f); return () => listeners.delete(f); },
    () => (OFFLINE ? current : location.pathname),
  );
}
