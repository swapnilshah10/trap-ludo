import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { track } from './account';
import { App } from './App';
import { OFFLINE } from './itch';
import { sound } from './board';
import { useGame } from './net/game';
import { portalReady } from './portal';
import { watchInstall } from './pwa/install';
import { startWorker } from './pwa/updates';

// Browsers allow sound only after the first touch or key.
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => sound.unlock(), { once: true });

const wake = () => { if (!document.hidden) useGame.getState().wake(); };
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);

if (!OFFLINE) watchInstall();
track('visit');

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
portalReady();

// The page itself comes first, the copy for offline use after it.
if (!OFFLINE) {
  if (document.readyState === 'complete') void startWorker();
  else window.addEventListener('load', () => void startWorker(), { once: true });
}
