import { useEffect, useRef } from 'react';
import type { ClientMsg, GameView, Seat } from '../net/protocol';
import { autoStep } from './logic/turn';

// Plays forced moves, and with `autoRoll` also rolls, for the person on this screen. `ready` means:
// it is their turn, the board has caught up, and an action can be sent now.
// Each view is answered once, so a refused message is not sent again. A new
// view (also the one after a reconnect) starts afresh.
export function useAutoPlay(view: GameView, ready: boolean, autoRoll: boolean, seat: Seat | null, send: (msg: ClientMsg) => void) {
  const sent = useRef<GameView | null>(null);
  const out = useRef(send);
  out.current = send;
  useEffect(() => {
    if (!ready || sent.current === view) return;
    const step = autoStep(view, autoRoll);
    if (!step) return;
    const timer = setTimeout(() => {
      sent.current = view;
      out.current(seat === null ? step.msg : { ...step.msg, seat });
    }, step.ms);
    return () => clearTimeout(timer);
  }, [view, ready, autoRoll, seat]);
}
