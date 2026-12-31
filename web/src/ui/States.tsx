// Screens for everything that is not a game: joining, waiting, and trouble.
import type { FormEvent, ReactNode } from 'react';
import { track } from '../account';
import { useGame } from '../net/game';
import { roomKeys } from '../net/storage';
import type { Problem } from '../net/store';
import { BackIcon, CaughtArt, FriendsArt, SnakeLadderArt } from './art/icons';
import { Button, IconButton, NameField } from './controls';
import { go } from './router';
import { useMyName } from './useMyName';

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

export function Connecting() {
  const failed = useGame((s) => s.failedTries) >= 2;
  return (
    <Notice
      art={<SnakeLadderArt />}
      title={failed ? 'No answer yet' : 'One moment'}
      text={failed ? 'We cannot reach the game server. Check your internet. We keep trying.' : 'Setting up the board.'}
    >
      <Button onClick={() => { useGame.getState().leave(); go('/'); }}>Back to the start</Button>
    </Notice>
  );
}

const PROBLEMS: Partial<Record<Problem, [title: string, text: string]>> = {
  room_not_found: ['No such room', 'The code may be wrong, or that game is over.'],
  room_full: ['This room is full', 'Every seat is taken. You can open your own room instead.'],
  already_started: ['They began without you', 'This game is running already. You can join the next room.'],
  server_full: ['Too many games', 'Every table is busy right now. Try again in a minute.'],
  bad_key: ['Your seat is gone', 'This room does not know this browser any more.'],
  not_in_room: ['Your seat is gone', 'You are not in this room any more.'],
  connection_lost: ['The line dropped', 'We lost the connection before the game was ready.'],
  replaced: ['Open in another tab', 'You are playing this game in another tab or window.'],
  room_closed: ['This room has closed', 'The game cannot go on, but a new one is quick to start.'],
};

export function ProblemScreen({ problem, code }: { problem: Problem; code: string | null }) {
  const { clearBlocked, resumeRoom } = useGame.getState();
  const [title, text] = PROBLEMS[problem] ?? ['Something went wrong', 'The server did not accept that. Try once more.'];
  const key = code && roomKeys.get(code);
  const again = problem === 'server_full' || problem === 'connection_lost' || problem === 'bad_key' || !PROBLEMS[problem];
  return (
    <Notice art={<CaughtArt />} title={title} text={text}>
      {problem === 'replaced' && code && key && <Button fill="gold" onClick={() => resumeRoom(code, key)}>Play here instead</Button>}
      {again && <Button fill="gold" onClick={clearBlocked}>{problem === 'bad_key' ? 'Join again' : 'Try again'}</Button>}
      <Button fill={again || problem === 'replaced' ? 'paper' : 'gold'} onClick={home}>Back to the start</Button>
    </Notice>
  );
}

export function JoinForm({ code }: { code: string }) {
  const [name, setName] = useMyName();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    track('room_join');
    useGame.getState().joinRoom(code, name.trim() || 'Player');
  };
  return (
    <main className="page">
      <form className="label join" onSubmit={submit}>
        <header className="page-head">
          <IconButton label="Back to the start" onClick={home}><BackIcon /></IconButton>
          <h1>Join room {code}</h1>
        </header>
        <FriendsArt />
        <NameField label="Your name" value={name} onChange={setName} placeholder="Type a name" autoFocus />
        <Button type="submit" fill="gold" className="wide big">Join</Button>
      </form>
    </main>
  );
}
