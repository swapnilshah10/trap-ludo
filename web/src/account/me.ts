import { useEffect } from 'react';
import { create } from 'zustand';
import { api } from './api';
import type { Me } from './api-types';
import { OFFLINE } from '../itch';
import { keepDaily } from './daily';

interface MeState { me: Me | null; loading: boolean }

// Loading from the start: the first screen that asks also starts the request.
const useStore = create<MeState>(() => ({ me: null, loading: true }));
let inFlight: Promise<void> | null = null;
let changes = 0; // an answer that was asked for before a sign-in must not undo it

function put(me: Me): void {
  changes++;
  useStore.setState({ me });
}

// Never rejects. After a failure `me` stays as it was.
export function loadMe(): Promise<void> {
  if (OFFLINE) { // no accounts there, so nobody is asked
    useStore.setState({ loading: false });
    return Promise.resolve();
  }
  inFlight ??= (async () => {
    const before = changes;
    useStore.setState({ loading: true });
    try {
      const me = await api<Me>('/me');
      if (changes === before) useStore.setState({ me });
    } catch {
      // The game works without it.
    } finally {
      inFlight = null;
      useStore.setState({ loading: false });
    }
  })();
  return inFlight;
}

export function useMe(): MeState {
  const state = useStore();
  useEffect(() => { if (!useStore.getState().me) void loadMe(); }, []);
  return state;
}

export async function signIn(credential: string): Promise<void> {
  put(await api<Me>('/auth/google', { method: 'POST', body: { credential } }));
  keepDaily(null); // the streak now belongs to somebody else, and the server knows it
}

export async function signOut(): Promise<void> {
  put(await api<Me>('/auth/logout', { method: 'POST' }));
  keepDaily(null);
}

export async function rename(name: string): Promise<void> {
  put(await api<Me>('/me', { method: 'PATCH', body: { name } }));
}

export async function deleteAccount(): Promise<void> {
  await api<void>('/me', { method: 'DELETE' });
  const { me } = useStore.getState();
  if (me) put({ ...me, user: null });
  keepDaily(null);
  void loadMe(); // the server gives this browser a new guest id
}
