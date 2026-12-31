// Room chat: a sheet from below on phones, a side panel on wide screens. It is
// not modal, so the game goes on behind it, and it says when it is your turn.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import { useGame } from '../net/game';
import { CHAT_MAX, type RoomInfo, type Seat } from '../net/protocol';
import { unreadIn } from '../net/store';
import { ChatIcon, CloseIcon, FaceIcon } from './art/icons';
import { Button, IconButton } from './controls';

const PHRASES = [t('Good luck!'), t('Nice trap!'), t('It’s a bluff!'), t('Hurry up!'), t('Oh no!'), t('So close!'), t('Well played!'), t('One more game?')];
const EMOJI = [...'😀😂🤣😅😊😍😎🤔😏😱😭😡🥳🤯😴🙈👍👎👏🙏💪🤞🤝👀🔥🎉💯💀🐍🎲'];
const PAUSE_MS = 1000; // the server takes one message a second

// There is somebody to talk to: another person in an online room.
export const hasChat = (room: RoomInfo, you: Seat | null): boolean =>
  room.mode === 'online' && room.players.some((p) => p.kind === 'human' && p.seat !== you);

export function ChatButton() {
  const open = useGame((s) => s.chatOpen);
  const unread = useGame(unreadIn);
  const openChat = useGame((s) => s.openChat);
  return (
    <IconButton
      label={unread > 0 ? t('Chat, {n} new', { n: unread }) : t('Chat')}
      className="chat-btn"
      aria-expanded={open}
      onClick={() => openChat(!open)}
    >
      <ChatIcon />
      {unread > 0 && <span className="unread" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </IconButton>
  );
}

// Keeps the sheet above the on-screen keyboard, which does not resize the page.
function useKeyboard(el: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      el.current?.style.setProperty('--keyboard', `${covered}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [el]);
}

export function Chat({ room, you, yourTurn = false }: { room: RoomInfo; you: Seat | null; yourTurn?: boolean }) {
  const open = useGame((s) => s.chatOpen);
  return open && hasChat(room, you) ? <Panel room={room} you={you} yourTurn={yourTurn} /> : null;
}

function Panel({ room, you, yourTurn }: { room: RoomInfo; you: Seat | null; yourTurn: boolean }) {
  const chat = useGame((s) => s.chat);
  const muted = useGame((s) => s.muted);
  const act = useGame((s) => s.act);
  const toggleMute = useGame((s) => s.toggleMute);
  const openChat = useGame((s) => s.openChat);
  const online = useGame((s) => s.status) === 'open';
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);
  const [resting, setResting] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useKeyboard(panel);

  useEffect(() => {
    const opener = document.activeElement;
    // On a touch screen the keyboard should wait until the field is tapped.
    if (matchMedia('(pointer: fine)').matches) field.current?.focus();
    else panel.current?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, []);

  const lines = chat.filter((l) => !muted.includes(l.seat));
  const newest = lines.at(-1)?.id;
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [newest]);

  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  const canSend = online && !resting;
  const send = (what: string): boolean => {
    const clean = what.trim();
    if (!clean || !canSend) return false;
    act({ type: 'chat', text: clean });
    setResting(true);
    return true;
  };
  const type = (value: string) => setText([...value].slice(0, CHAT_MAX).join(''));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (send(text)) setText('');
  };
  const left = CHAT_MAX - [...text].length;
  const others = room.players.filter((p) => p.kind === 'human' && p.seat !== you);

  return (
    <div
      ref={panel}
      className="chat"
      role="dialog"
      aria-label={t('Chat')}
      tabIndex={-1}
      style={{ '--seats': room.players.length } as React.CSSProperties}
      onKeyDown={(e) => { if (e.key === 'Escape') openChat(false); }}
    >
      <header>
        <h2>{t('Chat')}</h2>
        {yourTurn && <Button fill="gold" className="your-turn" onClick={() => openChat(false)}>{t('Your turn! Play')}</Button>}
        <IconButton label={t('Close the chat')} onClick={() => openChat(false)}><CloseIcon /></IconButton>
      </header>
      {!emoji && <ul className="mutes" aria-label={t('People')}>
        {others.map((p) => (
          <li key={p.seat}>
            <Emblem seat={p.seat} size={24} />
            <span>{p.name}</span>
            <button type="button" className="link" aria-pressed={muted.includes(p.seat)} aria-label={t('Mute {name}', { name: p.name })} onClick={() => toggleMute(p.seat)}>
              {muted.includes(p.seat) ? t('Unmute') : t('Mute')}
            </button>
          </li>
        ))}
      </ul>}
      <ul className="lines" role="log" aria-label={t('Messages')} tabIndex={0} ref={list}>
        {lines.length === 0 && <li className="none">{t('No messages yet. Say hello, or start bluffing.')}</li>}
        {lines.map((l) => (
          <li key={l.id} className={l.seat === you ? 'own' : ''}>
            <Emblem seat={l.seat} size={26} />
            <p dir="auto"><b>{l.seat === you ? t('You') : l.name}</b> {l.text}</p>
          </li>
        ))}
      </ul>
      {emoji ? (
        <div className="emoji" role="group" aria-label={t('Emoji')}>
          {EMOJI.map((e) => <button key={e} type="button" onClick={() => type(text + e)}>{e}</button>)}
        </div>
      ) : (
        <div className="phrases" role="group" aria-label={t('Quick messages')}>
          {PHRASES.map((p) => <button key={p} type="button" disabled={!canSend} onClick={() => send(p)}>{p}</button>)}
        </div>
      )}
      <form onSubmit={submit}>
        <IconButton label={t('Emoji')} aria-pressed={emoji} onClick={() => setEmoji(!emoji)}><FaceIcon size={26} /></IconButton>
        <input
          ref={field}
          type="text"
          aria-label={t('Message')}
          placeholder={t('Message')}
          value={text}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => type(e.target.value)}
        />
        {left <= 30 && <span className="left" aria-label={t('{n} characters left', { n: left })}>{left}</span>}
        <Button type="submit" disabled={!canSend || text.trim() === ''}>{t('Send')}</Button>
      </form>
    </div>
  );
}
