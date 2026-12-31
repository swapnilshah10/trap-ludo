import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { Emblem } from '../board';
import { useGame } from '../net/game';
import type { GameView, Player, Seat } from '../net/protocol';
import { FlagArt } from './art/icons';
import { reactionLabel, StickerArt } from './art/stickers';
import { MARKERS } from './logic/placement';

const STICKER_MS = 2600;

function Stickers({ seat }: { seat: Seat }) {
  const latest = useGame((s) => s.stickers.findLast((x) => x.seat === seat));
  const drop = useGame((s) => s.dropSticker);
  useEffect(() => {
    if (!latest) return;
    const t = setTimeout(() => drop(latest.id), STICKER_MS);
    return () => clearTimeout(t);
  }, [latest, drop]);
  return (
    <AnimatePresence>
      {latest && (
        <motion.span
          key={latest.id}
          className="sticker-pop"
          role="img"
          aria-label={reactionLabel(latest.reaction)}
          initial={{ scale: 1.7, rotate: -18, opacity: 0 }}
          animate={{ scale: 1, rotate: -7, opacity: 1 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          <StickerArt reaction={latest.reaction} size={58} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

const BUBBLE_MS = 5000;

function Bubble({ seat }: { seat: Seat }) {
  const line = useGame((s) => s.bubbles.find((b) => b.seat === seat));
  const drop = useGame((s) => s.dropBubble);
  useEffect(() => {
    if (!line) return;
    const t = setTimeout(() => drop(line.id), BUBBLE_MS);
    return () => clearTimeout(t);
  }, [line, drop]);
  return line ? <span className="bubble" key={line.id} dir="auto" role="status"><span className="sr-only">{line.name}: </span>{line.text}</span> : null;
}

function stateOf(p: Player, view: GameView, isYou: boolean): string {
  if (p.kind === 'human' && !p.connected) return 'Offline';
  if (p.autopilot) return 'Bot plays';
  if (view.phase === 'placing') return view.seats.find((s) => s.seat === p.seat)?.placed ? 'Ready' : 'Hiding…';
  if (isYou) return p.name === 'You' ? '' : 'You';
  return p.kind === 'bot' ? 'Bot' : '';
}

export function Players({ players, view, you }: { players: Player[]; view: GameView; you: Seat | null }) {
  const playing = view.phase === 'rolling' || view.phase === 'moving';
  return (
    <ul className={`players n${players.length}`} aria-label="Players">
      {players.map((p, i) => {
        const flags = view.markers.filter((m) => m.owner === p.seat).length;
        const state = stateOf(p, view, p.seat === you);
        const active = playing && view.turn === p.seat;
        return (
          <li key={p.seat} className={`${active ? 'active' : ''}${i >= players.length / 2 ? ' far' : ''}`} aria-current={active || undefined} style={{ '--seat': `var(--seat-${p.seat})` } as React.CSSProperties}>
            <Emblem seat={p.seat} size={34} mood={p.kind === 'human' && !p.connected ? 'sad' : 'calm'} />
            <span className="player-name">{p.name}</span>
            <span className="player-state">
              {playing && (
                <span className="flags" role="img" aria-label={flags === 0 ? 'No flags left' : `${flags} ${flags === 1 ? 'flag' : 'flags'} left`}>
                  {Array.from({ length: MARKERS }, (_, i) => <FlagArt key={i} seat={p.seat} up={i < flags} />)}
                </span>
              )}
              {state && <small>{state}</small>}
            </span>
            <Stickers seat={p.seat} />
            <Bubble seat={p.seat} />
          </li>
        );
      })}
    </ul>
  );
}
