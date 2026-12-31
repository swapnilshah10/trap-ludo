import { useSyncExternalStore } from 'react';

const EVENTS = ['online', 'offline'] as const;

// False only when the device knows that it has no network at all.
export const useOnline = (): boolean => useSyncExternalStore(
  (f) => {
    EVENTS.forEach((e) => window.addEventListener(e, f));
    return () => EVENTS.forEach((e) => window.removeEventListener(e, f));
  },
  () => navigator.onLine,
);
