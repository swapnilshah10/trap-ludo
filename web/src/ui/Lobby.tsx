import { useEffect, useState } from 'react';
import { Emblem } from '../board';
import { track } from '../account';
import { useGame } from '../net/game';
import type { Player, RoomInfo } from '../net/protocol';
import { BackIcon, BotArt, SettingsIcon } from './art/icons';
import { Chat, ChatButton, hasChat } from './Chat';
import { Button, IconButton } from './controls';

const shareLink = (code: string) => `${location.origin}/r/${code}`;
const shareText = (code: string) => `Play Trap Ludo with me. Room ${code}:`;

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
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <div className="share">
      {canShare && (
        <Button
          fill={isHost ? 'gold' : 'paper'}
          className="wide"
          onClick={() => { track('share_tap', 'share'); navigator.share({ title: 'Trap Ludo', text: shareText(code), url: link }).catch(() => undefined); }}
        >
          Share the link
        </Button>
      )}
      <a className="btn btn-paper" onClick={() => track('share_tap', 'whatsapp')} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${shareText(code)} ${link}`)}`}>
        WhatsApp
      </a>
      <Button fill={isHost && !canShare ? 'gold' : 'paper'} onClick={async () => { track('share_tap', 'copy'); setCopied((await copy(link)) ? 'yes' : 'no'); }}>{copied === 'yes' ? 'Copied' : 'Copy link'}</Button>
      {copied === 'no' && <p className="share-link">Copy this by hand: <span>{link}</span></p>}
      <span className="sr-only" role="status">{copied === 'yes' ? 'Link copied' : ''}</span>
    </div>
  );
}

export const winsText = (n: number): string => (n === 0 ? '' : n === 1 ? '1 win' : `${n} wins`);

function seatText(p: Player, you: number | null, host: number): { name: string; note: string } {
  if (p.kind === 'open') return { name: 'Open seat', note: 'A bot sits here if nobody comes' };
  if (p.kind === 'bot') return { name: p.name, note: `${p.level ?? 'medium'} bot` };
  const notes = [p.seat === you ? 'you' : '', p.seat === host ? 'host' : '', p.connected ? '' : 'offline', winsText(p.wins)].filter(Boolean);
  return { name: p.name, note: notes.join(', ') };
}

interface LobbyProps { room: RoomInfo; onLeave: () => void; onLearn: () => void; onSettings: () => void }

export function Lobby({ room, onLeave, onLearn, onSettings }: LobbyProps) {
  const you = useGame((s) => s.you);
  const acting = useGame((s) => s.acting);
  const act = useGame((s) => s.act);
  const isHost = you === room.host;
  const open = room.players.filter((p) => p.kind === 'open').length;
  const hostName = room.players.find((p) => p.seat === room.host)?.name ?? 'the host';

  return (
    <main className="page">
      <div className="label lobby">
        <header className="page-head">
          <IconButton label="Leave the room" onClick={onLeave}><BackIcon /></IconButton>
          <h1>{isHost ? 'Your room' : `${hostName}’s room`}</h1>
          {hasChat(room, you) && <ChatButton />}
          <IconButton label="Settings" onClick={onSettings}><SettingsIcon /></IconButton>
        </header>

        <div className="lobby-invite">
          <p className="code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
            {room.code.split('').map((c, i) => <span key={i} aria-hidden="true">{c}</span>)}
          </p>
          {open > 0 && <Share code={room.code} isHost={isHost} />}
        </div>

        <ul className="seats" aria-label="Players">
          {room.players.map((p) => {
            const { name, note } = seatText(p, you, room.host);
            return (
              <li key={p.seat} className={p.kind === 'open' ? 'open' : ''}>
                <Emblem seat={p.seat} size={40} />
                <span className="seat-name">{name}<small>{note}</small></span>
                {p.kind === 'bot' && <BotArt size={34} />}
              </li>
            );
          })}
        </ul>

        <div className="lobby-start">
          <button type="button" className="link" onClick={onLearn}>Learn while you wait (1 minute)</button>
          {isHost ? (
            <Button fill={open === 0 ? 'gold' : 'paper'} className="wide big" disabled={acting} onClick={() => act({ type: 'start' })}>
              {open === 0 ? 'Start' : open === 1 ? 'Start with a bot in the open seat' : `Start with ${open} bots`}
            </Button>
          ) : (
            <p className="waiting" role="status">Waiting for {hostName} to start</p>
          )}
        </div>
      </div>
      <Chat room={room} you={you} />
    </main>
  );
}
