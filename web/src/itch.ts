// This branch is the build for itch.io. It runs without our server, so what needs
// the server opens the full game in a new tab.
export const FULL_GAME = 'https://ludo.silentkillerop.me';
export const openFull = (path: string): void => { window.open(`${FULL_GAME}${path}?utm_source=itch`, '_blank', 'noopener'); };
