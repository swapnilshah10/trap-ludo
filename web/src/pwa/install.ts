// Installing the app. Chrome and Edge hand us a prompt to use later; on an
// iPhone or iPad the player has to do it by hand, so we can only explain it.
import { create } from 'zustand';
import { track } from '../account';
import { installKept } from '../net/storage';

interface PromptEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export type InstallWay = 'prompt' | 'ios' | null;

const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

// An iPad says it is a Mac, but no Mac has a touch screen.
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

let kept: PromptEvent | null = null;

export const useInstall = create<{ way: InstallWay }>(() => ({ way: null }));

/** Call early: the browser offers its prompt once, soon after loading. */
export function watchInstall(): void {
  if (installed()) return;
  if (isApple()) useInstall.setState({ way: 'ios' });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    kept = e as PromptEvent;
    useInstall.setState({ way: 'prompt' });
  });
  window.addEventListener('appinstalled', () => {
    kept = null;
    installKept.stop();
    track('install_done');
    useInstall.setState({ way: null });
  });
}

/** Opens the browser's own question. Each prompt can be used once. */
export async function askInstall(): Promise<void> {
  const event = kept;
  if (!event) return;
  kept = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'dismissed') installKept.stop();
  useInstall.setState({ way: null });
}
