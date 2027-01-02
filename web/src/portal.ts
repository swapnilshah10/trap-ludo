// What the game gets from a portal: Playgama Bridge (window.bridge) or the Y8
// SDK. Nothing here may stop the game: a blocked or slow SDK is skipped.
import { sound } from './board';
import { setHeld } from './hold';
import { PORTAL } from './itch';
import './styles/portal.css';

interface Bridge {
  initialize(): Promise<void>;
  setGameLoadingProgress?(percent: number): void;
  platform: {
    language?: string;
    isPaused?: boolean;
    isAudioEnabled?: boolean;
    on(event: string, f: (value: boolean) => void): void;
    sendMessage(message: string): void;
  };
  EVENT_NAME: { PAUSE_STATE_CHANGED: string; AUDIO_STATE_CHANGED: string };
}
declare global {
  interface Window {
    bridge?: Bridge;
    y8?: { sdk: () => { init: (config: { appId: string; autoLogin?: boolean }) => Promise<unknown> } };
  }
}

const Y8_SDK = 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js';
const WAIT = 4_000;
const within = <T>(work: Promise<T>): Promise<T | void> => Promise.race([work, new Promise<void>((done) => setTimeout(done, WAIT))]);

let hostPaused = false;
let hostMuted = false;

/** Holds the game and its sound while the tab is hidden or the host asks. */
function apply(): void {
  const away = document.hidden || hostPaused;
  setHeld(away);
  sound.hold(away || hostMuted);
  document.getElementById('root')?.toggleAttribute('inert', hostPaused);
}

async function playgama(): Promise<void> {
  const bridge = window.bridge;
  if (!bridge) return;
  await within(bridge.initialize());
  hostPaused = bridge.platform.isPaused === true;
  hostMuted = bridge.platform.isAudioEnabled === false;
  bridge.platform.on(bridge.EVENT_NAME.PAUSE_STATE_CHANGED, (value) => { hostPaused = value === true; apply(); });
  bridge.platform.on(bridge.EVENT_NAME.AUDIO_STATE_CHANGED, (value) => { hostMuted = value === false; apply(); });
}

async function y8(): Promise<void> {
  await within(new Promise<void>((done) => {
    const script = document.createElement('script');
    script.src = Y8_SDK;
    script.async = true;
    script.onload = script.onerror = () => done();
    document.head.appendChild(script);
  }));
  // The ID comes from the developer page on Y8. Without one the game runs and
  // the SDK stays idle. No sign-in, so guests play at once.
  const appId = import.meta.env.VITE_Y8_APP_ID;
  if (appId && window.y8) await within(window.y8.sdk().init({ appId, autoLogin: false }));
}

/** The game's language before the first screen, if the player has not chosen one. */
const LANGUAGE_KEY = 'trap-ludo.language';
function useHostLanguage(): void {
  const code = window.bridge?.platform.language?.slice(0, 2).toLowerCase();
  try {
    if (code && ['en', 'hi', 'mr', 'gu'].includes(code) && !localStorage.getItem(LANGUAGE_KEY)) localStorage.setItem(LANGUAGE_KEY, code);
  } catch { /* storage is blocked */ }
}

export async function startPortal(): Promise<void> {
  document.documentElement.dataset.portal = PORTAL ?? '';
  document.addEventListener('visibilitychange', apply);
  try {
    if (PORTAL === 'playgama') { await playgama(); useHostLanguage(); }
    else if (PORTAL === 'y8') void y8().catch(() => {});
  } catch { /* the game works without it */ }
  apply();
}

/** Call once the first screen is drawn. */
export function portalReady(): void {
  if (PORTAL !== 'playgama') return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      window.bridge?.setGameLoadingProgress?.(100);
      window.bridge?.platform.sendMessage('game_ready');
    } catch { /* not on a platform */ }
  }));
}
