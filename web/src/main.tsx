import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import '@fontsource/rozha-one/400.css';
import './styles/tokens.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { track } from './account';
import { App } from './App';
import { sound } from './board';
import { useGame } from './net/game';

// Browsers allow sound only after the first touch or key.
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => sound.unlock(), { once: true });

const wake = () => { if (!document.hidden) useGame.getState().wake(); };
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);

track('visit');

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
