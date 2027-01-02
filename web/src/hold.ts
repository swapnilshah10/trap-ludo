// The game is held while the host asks for it: a hidden tab, an ad, a pause.
let on = false;
const listeners = new Set<() => void>();

export const held = (): boolean => on;
export function setHeld(next: boolean): void {
  if (next === on) return;
  on = next;
  listeners.forEach((f) => f());
}
export function onHeld(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
