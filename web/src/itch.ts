// This branch is the build for itch.io. It runs without our server, so what needs
// the server opens the full game in a new tab.

/** Set by `vite build --mode itch`. The tests run without it, as the full site does. */
export const ITCH = import.meta.env.MODE === 'itch';
export const FULL_GAME = 'https://ludo.silentkillerop.me';
export const openFull = (path: string): void => { window.open(`${FULL_GAME}${path}?utm_source=itch`, '_blank', 'noopener'); };
/** The address that people share. */
export const site = (): { host: string; origin: string } => (ITCH ? { host: new URL(FULL_GAME).host, origin: FULL_GAME } : location);
