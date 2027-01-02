import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import { useGame } from '../net/game';
import type { GameView, Player, Seat } from '../net/protocol';
import { reactionLabel, StickerArt } from './art/stickers';
import { partnerOf } from './logic/narrate';
import { teamOrder } from './Options';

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

// Only what matters now. Tokens are on the board.
function stateOf(p: Player, view: GameView, you: Seat | null): string {
  const place = view.ranking.indexOf(p.seat) + 1;
  if (place > 0) return `#${place}`;
  if (p.autopilot) return t('Bot plays');
  if (p.kind === 'human' && !p.connected) return t('Offline');
  if (view.phase === 'placing') return view.seats.find((s) => s.seat === p.seat)?.placed ? t('Ready') : t('Hiding');
  if (view.frozen.includes(p.seat)) return t('Frozen');
  const left = view.seats.find((s) => s.seat === p.seat)?.traps;
  if (left === 0) return t('Trap used');
  if (left === 1 && view.traps_each > 1) return t('1 trap left');
  if (view.options.teams && you !== null && p.seat === partnerOf(you)) return t('Partner');
  return '';
}

export function Players({ players, view, you }: { players: Player[]; view: GameView; you: Seat | null }) {
  const { teams } = view.options;
  const order = teams ? teamOrder(you) : players.map((p) => p.seat).sort(); // the order of the turns
  const inOrder = order.flatMap((seat) => players.find((p) => p.seat === seat) ?? []);
  const playing = view.phase === 'rolling' || view.phase === 'moving';
  return (
    <ul className={`players n${players.length}${teams ? ' teams' : ''}`} aria-label={t('Players')}>
      {inOrder.map((p, i) => {
        const state = stateOf(p, view, you);
        const active = playing && view.turn === p.seat;
        return (
          <li key={p.seat} className={`${active ? 'active' : ''}${i >= players.length / 2 ? ' far' : ''}`} aria-current={active || undefined} style={{ '--seat': `var(--seat-${p.seat})` } as React.CSSProperties}>
            <Emblem seat={p.seat} size={28} mood={p.kind === 'human' && !p.connected ? 'sad' : 'calm'} />
            <span className="player-name">{p.seat === you ? t('You') : p.name}</span>
            {state && <small className="player-state">{state}</small>}
            <Stickers seat={p.seat} />
            <Bubble seat={p.seat} />
          </li>
        );
      })}
    </ul>
  );
}

/** The daily run has no opponents to show: the score takes their place. */
export function RunSoFar({ view, rolls }: { view: GameView; rolls: number }) {
  const home = view.seats[0]?.tokens.filter((x) => x === 56).length ?? 0;
  return (
    <dl className="run">
      <div><dt>{t('Rolls so far')}</dt><dd>{rolls}</dd></div>
      <div><dt>{t('Tokens home')}</dt><dd>{t('{n} of 2', { n: home })}</dd></div>
    </dl>
  );
}
