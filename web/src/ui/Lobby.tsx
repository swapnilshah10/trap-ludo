import { useEffect, useState } from 'react';
import { track } from '../account';
import { Emblem } from '../board';
import { t } from '../i18n';
import { useGame } from '../net/game';
import type { BotLevel, Player, RoomInfo, Seat } from '../net/protocol';
import { BackIcon, BotArt, SettingsIcon, SwapIcon } from './art/icons';
import { Chat, ChatButton, hasChat } from './Chat';
import { Button, IconButton } from './controls';
import { NewVersion } from './NewVersion';
import { OptionNotes } from './Options';
import { Seats } from './Seats';

const shareLink = (code: string) => `${location.origin}/r/${code}`;
const shareText = (code: string) => t('Play Trap Ludo with me. Room {code}:', { code });

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // blocked, or the page is not on https
  }
}

// Sharing is the next step while seats are open, unless it is not your room.
function Share({ code, isHost }: { code: string; isHost: boolean }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const link = shareLink(code);
  const canShare = typeof navigator.share === 'function';
  useEffect(() => {
    if (copied !== 'yes') return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="share">
      {canShare && (
        <Button
          fill={isHost ? 'gold' : 'paper'}
          className="wide"
          onClick={() => { track('share_tap', 'share'); navigator.share({ title: 'Trap Ludo', text: shareText(code), url: link }).catch(() => undefined); }}
        >
          {t('Share the link')}
        </Button>
      )}
      <a className="btn btn-paper" onClick={() => track('share_tap', 'whatsapp')} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${shareText(code)} ${link}`)}`}>
        WhatsApp
      </a>
      <Button fill={isHost && !canShare ? 'gold' : 'paper'} onClick={async () => { track('share_tap', 'copy'); setCopied((await copy(link)) ? 'yes' : 'no'); }}>{copied === 'yes' ? t('Copied') : t('Copy link')}</Button>
      {copied === 'no' && <p className="share-link">{t('Copy this by hand:')} <span>{link}</span></p>}
      <span className="sr-only" role="status">{copied === 'yes' ? t('Link copied') : ''}</span>
    </div>
  );
}

export const winsText = (n: number): string => (n === 0 ? '' : n === 1 ? t('1 win') : t('{n} wins', { n }));

export const BOT_NAMES: Record<BotLevel, string> = { easy: t('Easy bot'), medium: t('Medium bot'), hard: t('Hard bot') };

function seatText(p: Player, you: Seat | null, host: Seat, short = false): { name: string; note: string } {
  if (p.kind === 'open') return { name: t('Open seat'), note: short ? t('or a bot') : t('A bot sits here if nobody comes') };
  if (p.kind === 'bot') return { name: p.name, note: BOT_NAMES[p.level ?? 'medium'] };
  const notes = [p.seat === you ? t('you') : '', p.seat === host ? t('host') : '', p.connected ? '' : t('offline'), winsText(p.wins)].filter(Boolean);
  return { name: p.name, note: notes.join(', ') };
}

interface LobbyProps { room: RoomInfo; onLeave: () => void; onLearn: () => void; onSettings: () => void }

export function Lobby({ room, onLeave, onLearn, onSettings }: LobbyProps) {
  const you = useGame((s) => s.you);
  const acting = useGame((s) => s.acting);
  const act = useGame((s) => s.act);
  const isHost = you === room.host;
  const { teams } = room.options;
  const open = room.players.filter((p) => p.kind === 'open').length;
  const hostName = room.players.find((p) => p.seat === room.host)?.name ?? t('Someone');

  // Teams: the host picks two seats to swap, others take an open seat.
  const [picked, setPicked] = useState<Seat | null>(null);
  const people = room.players.map((p) => p.name).join('/');
  useEffect(() => setPicked(null), [people, you]);
  const canMove = (p: Player) => teams && (isHost || (p.kind === 'open' && you !== null));
  const move = (seat: Seat) => {
    if (!isHost && you !== null) return act({ type: 'swap_seats', a: you, b: seat });
    if (picked === null) return setPicked(seat);
    if (picked !== seat) act({ type: 'swap_seats', a: picked, b: seat });
    setPicked(null);
  };
  const pickedPlayer = room.players.find((p) => p.seat === picked);
  const teamHint = !teams ? ''
    : !isHost ? (open > 0 ? t('Tap an open seat to move there.') : '')
    : pickedPlayer ? t('Now tap the new seat for {name}.', { name: seatText(pickedPlayer, you, room.host).name })
    : t('Tap two seats to swap them.');

  return (
    <main className="page">
      <div className={`label lobby${teams ? ' with-teams' : ''}`}>
        <header className="page-head">
          <IconButton label={t('Leave the room')} onClick={onLeave}><BackIcon /></IconButton>
          <h1>{isHost ? t('Your room') : t('{name}’s room', { name: hostName })}</h1>
          {hasChat(room, you) && <ChatButton />}
          <IconButton label={t('Settings')} onClick={onSettings}><SettingsIcon /></IconButton>
        </header>

        <div className="lobby-invite">
          <NewVersion />
          <p className="code" aria-label={t('Room code {code}', { code: room.code.split('').join(' ') })}>
            {room.code.split('').map((c, i) => <span key={i} aria-hidden="true">{c}</span>)}
          </p>
          {open > 0 && <Share code={room.code} isHost={isHost} />}
        </div>

        <div className="lobby-seats">
          <OptionNotes options={room.options} />
          <Seats seats={room.players.map((p) => p.seat)} teams={teams} you={you} label={t('Players')}>
            {(seat) => {
              const p = room.players.find((x) => x.seat === seat)!;
              const { name, note } = seatText(p, you, room.host, teams);
              const inside = (
                <>
                  <Emblem seat={seat} size={teams ? 34 : 40} />
                  <span className="seat-name">{name}<small>{note}</small></span>
                  {!teams && p.kind === 'bot' && <BotArt size={34} />}
                </>
              );
              return (
                <li className={p.kind === 'open' ? 'open' : ''}>
                  {canMove(p)
                    ? <button type="button" className="seat-btn" aria-pressed={isHost ? picked === seat : undefined} disabled={acting} onClick={() => move(seat)}>{inside}<SwapIcon size={18} /></button>
                    : inside}
                </li>
              );
            }}
          </Seats>
          {teamHint && <p className="team-hint" role="status">{teamHint}</p>}
        </div>

        <div className="lobby-start">
          <button type="button" className="link" onClick={onLearn}>{t('Learn while you wait (1 minute)')}</button>
          {isHost ? (
            <Button fill={open === 0 ? 'gold' : 'paper'} className="wide big" disabled={acting} onClick={() => act({ type: 'start' })}>
              {open === 0 ? t('Start') : open === 1 ? t('Start with a bot in the open seat') : t('Start with {n} bots', { n: open })}
            </Button>
          ) : (
            <p className="waiting" role="status">{t('Waiting for {name} to start', { name: hostName })}</p>
          )}
        </div>
      </div>
      <Chat room={room} you={you} />
    </main>
  );
}
