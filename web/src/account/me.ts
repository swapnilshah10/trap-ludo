import { useEffect } from 'react';
import { create } from 'zustand';
import { api } from './api';
import type { Me } from './api-types';
import { keepDaily } from './daily';

interface MeState { me: Me | null; loading: boolean }

// Loading from the start: the first screen that asks also starts the request.
const useStore = create<MeState>(() => ({ me: null, loading: true }));

function put(me: Me): void {
  useStore.setState({ me });
}

// There are no accounts on itch.io, so nobody is asked.
export function loadMe(): Promise<void> {
  useStore.setState({ loading: false });
  return Promise.resolve();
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
