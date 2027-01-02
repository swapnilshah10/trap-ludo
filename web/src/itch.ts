// This branch is the build for itch.io. It runs without our server, so what needs
// the server opens the full game in a new tab.

/** Set by `vite build --mode itch`. The tests run without it, as the full site does. */
export const ITCH = import.meta.env.MODE === 'itch';
// The same switch serves the game portals (`--mode playgama` or `y8`). They allow
// no links out, so there nothing opens the full game.
export const PORTAL: 'playgama' | 'y8' | null = import.meta.env.MODE === 'playgama' || import.meta.env.MODE === 'y8' ? import.meta.env.MODE : null;
/** Every game runs in the page: no server, no accounts, no usage events. */
export const OFFLINE = ITCH || PORTAL !== null;
export const FULL_GAME = 'https://ludo.silentkillerop.me';
export const openFull = (path: string): void => { window.open(`${FULL_GAME}${path}?utm_source=itch`, '_blank', 'noopener'); };
/** The address that people share. */
export const site = (): { host: string; origin: string } => (ITCH ? { host: new URL(FULL_GAME).host, origin: FULL_GAME } : location);
