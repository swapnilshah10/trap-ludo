// Addresses: /, /new/<mode>, /r/<code>, /how-to-play, /me and /privacy.
import { useSyncExternalStore } from 'react';

export type NewMode = 'friends' | 'local' | 'bot';
export type Route = { page: 'home' } | { page: 'new'; mode: NewMode } | { page: 'room'; code: string } | { page: 'guide' } | { page: 'me' } | { page: 'privacy' };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
window.addEventListener('popstate', notify);

// ?mock=1 and friends survive navigation in dev.
export function go(path: string, replace = false): void {
  history[replace ? 'replaceState' : 'pushState'](null, '', path + (import.meta.env.DEV ? location.search : ''));
  window.scrollTo(0, 0);
  notify();
}

export function parseRoute(path: string): Route {
  const [, page, arg = ''] = path.split('/');
  if (page === 'r' && arg) return { page: 'room', code: decodeURIComponent(arg).toUpperCase() };
  if (page === 'new' && (arg === 'friends' || arg === 'local' || arg === 'bot')) return { page: 'new', mode: arg };
  if (page === 'how-to-play') return { page: 'guide' };
  if (page === 'me' || page === 'privacy') return { page };
  return { page: 'home' };
}

export function usePath(): string {
  return useSyncExternalStore(
    (f) => { listeners.add(f); return () => listeners.delete(f); },
    () => location.pathname,
  );
}
