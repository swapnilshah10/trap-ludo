import { useState } from 'react';
import { t } from '../i18n';
import { FULL_GAME } from '../itch';
import type { GameView, RoomInfo, Seat } from '../net/protocol';
import { Button } from '../ui/controls';
import { type Card, dailyCard, gameCard } from './draw';
import { type GameLog, gameOf, momentsOf } from './moment';
import { ShareDialog } from './ShareDialog';
import type { DailyRun } from './words';

const MOST = 4; // pictures to choose from

const sentence = ({ words }: Card) => `${/[.!?]$/.test(words.title) ? words.title : `${words.title}.`} ${words.line}`;

interface Props { room: RoomInfo; view: GameView; you: Seat | null; log: GameLog; className?: string }

export function ShareButton({ room, view, you, log, className }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>{t('Share')}</Button>
      {open && <GamePictures room={room} view={view} you={you} log={log} onClose={() => setOpen(false)} />}
    </>
  );
}

function GamePictures({ room, view, you, log, onClose }: Omit<Props, 'className'> & { onClose: () => void }) {
  // As it was when the button was pressed: a rematch may begin behind the dialog.
  const [cards] = useState(() => {
    const game = gameOf(room, view, you, log);
    const names = Object.fromEntries(room.players.map((p) => [p.seat, p.name]));
    return momentsOf(game).slice(0, MOST).map((m) => () => gameCard(m, game, names, 'ludo.silentkillerop.me'));
  });
  return <ShareDialog cards={cards} url={`${FULL_GAME}/`} text={sentence} onClose={onClose} />;
}

export function DailyShareButton({ run, fill, className }: { run: DailyRun; fill?: 'gold' | 'paper'; className?: string }) {
  const [cards, setCards] = useState<(() => Card)[] | null>(null);
  // Says nothing about where the flags are.
  const text = run.rolls === 1
    ? t('Trap Ludo daily board {number}: 1 roll. Can you beat that?', { number: run.number })
    : t('Trap Ludo daily board {number}: {rolls} rolls. Can you beat that?', { number: run.number, rolls: run.rolls });
  return (
    <>
      <Button fill={fill} className={className} onClick={() => setCards([() => dailyCard(run, 'ludo.silentkillerop.me')])}>{t('Share my result')}</Button>
      {cards && <ShareDialog cards={cards} url={`${FULL_GAME}/daily`} text={() => text} onClose={() => setCards(null)} />}
    </>
  );
}
