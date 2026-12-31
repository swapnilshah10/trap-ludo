// What the device does during a game: stay awake, buzz, and call the player
// back when the page is in the background.
import { useEffect } from 'react';
import { sound } from '../board';
import { t } from '../i18n';
import type { EventBatch } from '../board/contract';
import { useGame } from '../net/game';
import type { Seat } from '../net/protocol';

const buzz = (pattern: number | number[]) => {
  // Before the first tap on a page the browser refuses, and logs a complaint.
  if (navigator.userActivation?.hasBeenActive === false) return;
  if (useGame.getState().settings.vibrate) navigator.vibrate?.(pattern);
};

export function useTableManners(yourTurn: boolean, you: Seat | null, batch: EventBatch | null) {
  useEffect(() => {
    if (!yourTurn || you === null) return;
    buzz(60);
    if (!document.hidden) return;
    const title = document.title;
    document.title = t('Your turn! | Trap Ludo');
    sound.tap();
    const seen = () => { if (!document.hidden) document.title = title; };
    document.addEventListener('visibilitychange', seen);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      document.title = title;
    };
  }, [yourTurn, you]);

  useEffect(() => {
    const trap = batch?.events.find((e) => e.type === 'trapped');
    if (trap && (you === null || trap.seat === you || trap.owner === you)) buzz([90, 50, 180]);
  }, [batch, you]);

  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const hold = async () => {
      if (document.hidden) return; // the browser drops the lock of a hidden page
      const next = await navigator.wakeLock.request('screen').catch(() => null); // low battery
      if (over) void next?.release();
      else lock = next;
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, []);
}
