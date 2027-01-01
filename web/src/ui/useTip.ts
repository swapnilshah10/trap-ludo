import { useEffect, useRef, useState } from 'react';
import type { GameView } from '../net/protocol';
import { tipsKept } from '../net/storage';
import { tipFor, type Tip, type TipId } from './logic/tips';

const GAMES_WITH_TIPS = 2;

// The tip for this moment, if there is one. A tip is spent once it was shown,
// and it goes away by itself when the moment has passed.
export function useTip(view: GameView, myMove: boolean, gameNo: number) {
  const counted = useRef(0);
  useEffect(() => {
    if (counted.current === gameNo || view.phase !== 'placing') return;
    counted.current = gameNo;
    const kept = tipsKept.get();
    tipsKept.save({ ...kept, games: kept.games + 1 });
  }, [gameNo, view.phase]);

  const [active, setActive] = useState<{ tip: Tip; view: GameView } | null>(null);
  const looked = useRef<GameView | null>(null);
  useEffect(() => {
    if (!myMove || looked.current === view) return;
    looked.current = view;
    const kept = tipsKept.get();
    if (kept.games > GAMES_WITH_TIPS) return;
    const tip = tipFor(view, kept.seen as TipId[]);
    if (!tip) return;
    tipsKept.save({ ...kept, seen: [...kept.seen, tip.id] });
    setActive({ tip, view });
  }, [view, myMove]);

  const fresh = myMove && active?.view === view;
  return { tip: fresh ? active.tip : null, dismiss: () => setActive(null) };
}
