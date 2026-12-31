// Room chat: a sheet from below on phones, a side panel on wide screens. It is
// not modal, so the game goes on behind it, and it says when it is your turn.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Emblem } from '../board';
import { useGame } from '../net/game';
import { CHAT_MAX, type RoomInfo, type Seat } from '../net/protocol';
import { unreadIn } from '../net/store';
import { ChatIcon, CloseIcon, FaceIcon } from './art/icons';
import { Button, IconButton } from './controls';

const PHRASES = ['Good luck!', 'Nice trap!', 'It’s a bluff!', 'Hurry up!', 'Oh no!', 'So close!', 'Well played!', 'One more game?'];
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
      label={unread > 0 ? `Chat, ${unread} new` : 'Chat'}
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
    const t = setTimeout(() => setResting(false), PAUSE_MS);
    return () => clearTimeout(t);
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
      aria-label="Chat"
      tabIndex={-1}
      style={{ '--seats': room.players.length } as React.CSSProperties}
      onKeyDown={(e) => { if (e.key === 'Escape') openChat(false); }}
    >
      <header>
        <h2>Chat</h2>
        {yourTurn && <Button fill="gold" className="your-turn" onClick={() => openChat(false)}>Your turn! Play</Button>}
        <IconButton label="Close the chat" onClick={() => openChat(false)}><CloseIcon /></IconButton>
      </header>
      {!emoji && <ul className="mutes" aria-label="People">
        {others.map((p) => (
          <li key={p.seat}>
            <Emblem seat={p.seat} size={24} />
            <span>{p.name}</span>
            <button type="button" className="link" aria-pressed={muted.includes(p.seat)} aria-label={`Mute ${p.name}`} onClick={() => toggleMute(p.seat)}>
              {muted.includes(p.seat) ? 'Unmute' : 'Mute'}
            </button>
          </li>
        ))}
      </ul>}
      <ul className="lines" role="log" aria-label="Messages" tabIndex={0} ref={list}>
        {lines.length === 0 && <li className="none">No messages yet. Say hello, or start bluffing.</li>}
        {lines.map((l) => (
          <li key={l.id} className={l.seat === you ? 'own' : ''}>
            <Emblem seat={l.seat} size={26} />
            <p dir="auto"><b>{l.seat === you ? 'You' : l.name}</b> {l.text}</p>
          </li>
        ))}
      </ul>
      {emoji ? (
        <div className="emoji" role="group" aria-label="Emoji">
          {EMOJI.map((e) => <button key={e} type="button" onClick={() => type(text + e)}>{e}</button>)}
        </div>
      ) : (
        <div className="phrases" role="group" aria-label="Quick messages">
          {PHRASES.map((p) => <button key={p} type="button" disabled={!canSend} onClick={() => send(p)}>{p}</button>)}
        </div>
      )}
      <form onSubmit={submit}>
        <IconButton label="Emoji" aria-pressed={emoji} onClick={() => setEmoji(!emoji)}><FaceIcon size={26} /></IconButton>
        <input
          ref={field}
          type="text"
          aria-label="Message"
          placeholder="Message"
          value={text}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => type(e.target.value)}
        />
        {left <= 30 && <span className="left" aria-label={`${left} characters left`}>{left}</span>}
        <Button type="submit" fill="gold" disabled={!canSend || text.trim() === ''}>Send</Button>
      </form>
    </div>
  );
}
