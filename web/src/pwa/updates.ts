// Starts the service worker (sw.js) and decides when a new version may take
// over: only while the player is on the home screen, never during a game.
import { create } from 'zustand';
import { useGame } from '../net/game';

const CHECK_EVERY = 30 * 60_000;

export const useUpdate = create<{ waiting: ServiceWorker | null }>(() => ({ waiting: null }));

const idle = (): boolean => {
  const { room, status } = useGame.getState();
  return room === null && status === 'idle' && location.pathname === '/' && !document.querySelector('dialog[open], .tutorial');
};

let wanted = false; // the player asked for the new version, so any screen may reload

/** The new worker takes over, and `controllerchange` then reloads the page. */
export const applyUpdate = (): void => useUpdate.getState().waiting?.postMessage('take-over');

/** Gets the newest version now, for a page that is too old to go on. */
export async function reloadFresh(): Promise<void> {
  wanted = true;
  if (useUpdate.getState().waiting) return applyUpdate();
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  await reg?.update().catch(() => undefined);
  const next = reg?.installing;
  if (next) {
    await new Promise<void>((done) => {
      next.addEventListener('statechange', () => { if (next.state !== 'installing') done(); });
      setTimeout(done, 8000);
    });
  }
  if (reg?.waiting) reg.waiting.postMessage('take-over');
  else location.reload();
}

/** Whether the server's page starts the same code as this one. */
async function isNewest(): Promise<boolean> {
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/"]')?.getAttribute('src');
  const page = await fetch('/', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '');
  return entry != null && page.includes(entry);
}

export async function startWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // The first worker of a new visitor brings the same version: nothing to reload.
  let first = sw.controller === null;
  let current = false; // this page is already the new version, only its worker is not
  let stale = false; // a new version is in charge, but this page is the old one
  const reloadWhenIdle = () => { if (stale && (wanted || idle())) location.reload(); };
  sw.addEventListener('controllerchange', () => {
    if (first || current) { first = current = false; return; }
    stale = true;
    reloadWhenIdle();
  });

  const reg = await sw.register('/sw.js').catch(() => null);
  if (!reg) return;
  const offer = async () => {
    const next = reg.waiting;
    if (!next || !sw.controller) return;
    if (await isNewest()) {
      current = true;
      next.postMessage('take-over');
    } else useUpdate.setState({ waiting: next });
  };
  void offer();
  reg.addEventListener('updatefound', () => {
    const next = reg.installing;
    next?.addEventListener('statechange', () => { if (next.state === 'installed') void offer(); });
  });

  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Nobody is looking: the best moment to switch.
      if (idle()) applyUpdate();
      return;
    }
    reloadWhenIdle();
    if (Date.now() - checked < CHECK_EVERY) return;
    checked = Date.now();
    reg.update().catch(() => undefined);
  });
}
