// Screens for everything that is not a game: joining, waiting, and trouble.
import type { FormEvent, ReactNode } from 'react';
import { track } from '../account';
import { t } from '../i18n';
import { OFFLINE } from '../itch';
import { nextGameHere, useGame } from '../net/game';
import { roomKeys, savedName } from '../net/storage';
import type { Problem } from '../net/store';
import { BackIcon, CaughtArt, FriendsArt, SnakeLadderArt } from './art/icons';
import { Button, IconButton, NameField } from './controls';
import { createMessage, firstDraft } from './logic/setup';
import { go } from './router';
import { useCountdown } from './useCountdown';
import { useMyName } from './useMyName';
import { useOnline } from './useOnline';

const home = () => { useGame.getState().clearBlocked(); go('/'); };

const Notice = ({ art, title, text, children }: { art: ReactNode; title: string; text: string; children?: ReactNode }) => (
  <main className="page">
    <div className="label notice">
      {art}
      <h1>{title}</h1>
      <p role="status">{text}</p>
      <div className="notice-actions">{children}</div>
    </div>
  </main>
);

// Playing a bot needs no server: the rules and the bot run in this page.
function botHere() {
  const game = useGame.getState();
  game.leave();
  nextGameHere();
  const draft = firstDraft('bot');
  game.createRoom(createMessage('bot', { ...draft, names: [savedName.get()] }), true);
  go('/', true);
}

function NextTry({ at }: { at: number }) {
  const seconds = useCountdown(at) ?? 0;
  return <small className="next-try">{seconds > 0 ? t('Next try in {n} s', { n: seconds }) : t('Trying now…')}</small>;
}

export function Connecting() {
  const failed = useGame((s) => s.failedTries) >= 2;
  const trouble = useGame((s) => s.trouble);
  const online = useOnline();
  const stuck = failed || (!online && !OFFLINE);
  // Offline builds have no server: only loading the game itself can fail.
  if (OFFLINE && failed) {
    return (
      <Notice art={<SnakeLadderArt />} title={t('The game did not load')} text={t('Check your connection, then reload.')}>
        <Button fill="gold" onClick={() => location.reload()}>{t('Reload')}</Button>
        <Button onClick={() => { useGame.getState().leave(); go('/'); }}>{t('Back to the start')}</Button>
      </Notice>
    );
  }
  return (
    <Notice
      art={<SnakeLadderArt />}
      title={stuck ? t('No answer yet') : t('One moment')}
      text={!online && !OFFLINE ? t('You are offline. We go on as soon as you are back.') : failed ? t('We cannot reach the game server. Check your internet. We’ll keep trying.') : t('Setting up the board.')}
    >
      {stuck && online && trouble && <NextTry at={trouble.retryAt} />}
      {stuck && online && <Button fill="gold" onClick={() => useGame.getState().wake()}>{t('Retry now')}</Button>}
      {stuck && <Button onClick={botHere}>{t('Play a bot offline')}</Button>}
      <Button onClick={() => { useGame.getState().leave(); go('/'); }}>{t('Back to the start')}</Button>
      {stuck && <small className="fault">{t('Error code: {code}', { code: online ? trouble?.fault ?? 'timeout' : 'offline' })}</small>}
    </Notice>
  );
}

/** For everything that needs other people or the server, with what works without. */
export const NeedsConnection = ({ text }: { text: string }) => (
  <Notice art={<SnakeLadderArt />} title={t('This needs a connection')} text={text}>
    <Button fill="gold" onClick={() => go('/new/bot', true)}>{t('Play a bot')}</Button>
    <Button onClick={() => go('/new/local', true)}>{t('Pass and play')}</Button>
    <button type="button" className="link" onClick={() => go('/')}>{t('Back to the start')}</button>
  </Notice>
);

const PROBLEMS: Partial<Record<Problem, [title: string, text: string]>> = {
  room_not_found: [t('No such room'), t('The code may be wrong, or that game is over.')],
  room_full: [t('This room is full'), t('Every seat is taken. You can open your own room instead.')],
  already_started: [t('They began without you'), t('This game is running already. You can join the next room.')],
  server_full: [t('Too many games'), t('Every table is busy right now. Try again in a minute.')],
  bad_key: [t('Your seat is gone'), t('This room does not know this browser any more.')],
  not_in_room: [t('Your seat is gone'), t('You are not in this room any more.')],
  connection_lost: [t('The connection dropped'), t('We lost the connection before the game was ready.')],
  replaced: [t('Open in another tab'), t('You are playing this game in another tab or window.')],
  room_closed: [t('This room has closed'), t('The game cannot go on, but a new one is quick to start.')],
  daily_off: [t('No daily board right now'), t('It takes a short break. All other games are open.')],
};

export function ProblemScreen({ problem, code }: { problem: Problem; code: string | null }) {
  const { clearBlocked, resumeRoom } = useGame.getState();
  const [title, text] = PROBLEMS[problem] ?? [t('Something went wrong'), t('The server did not accept that. Try once more.')];
  const key = code && roomKeys.get(code);
  const again = problem === 'server_full' || problem === 'connection_lost' || problem === 'bad_key' || !PROBLEMS[problem];
  return (
    <Notice art={<CaughtArt />} title={title} text={text}>
      {problem === 'replaced' && code && key && <Button fill="gold" onClick={() => resumeRoom(code, key)}>{t('Play here instead')}</Button>}
      {again && <Button fill="gold" onClick={clearBlocked}>{problem === 'bad_key' ? t('Join again') : t('Try again')}</Button>}
      <Button fill={again || problem === 'replaced' ? 'paper' : 'gold'} onClick={home}>{t('Back to the start')}</Button>
    </Notice>
  );
}

export function JoinForm({ code }: { code: string }) {
  const [name, setName] = useMyName();
  const online = useOnline();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!online) return;
    track('room_join');
    useGame.getState().joinRoom(code, name.trim() || t('Player'));
  };
  return (
    <main className="page">
      <form className="label join" onSubmit={submit}>
        <header className="page-head">
          <IconButton label={t('Back to the start')} onClick={home}><BackIcon /></IconButton>
          <h1>{t('Join room {code}', { code })}</h1>
        </header>
        <FriendsArt />
        <NameField label={t('Your name')} value={name} onChange={setName} placeholder={t('Type a name')} autoFocus />
        {!online && <p className="offline-note" role="status">{t('You are offline. The button works again when the connection is back.')}</p>}
        <Button type="submit" fill="gold" className="wide big" disabled={!online}>{t('Join')}</Button>
      </form>
    </main>
  );
}
