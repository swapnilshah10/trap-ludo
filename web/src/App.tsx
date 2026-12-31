import { useCallback, useEffect, useRef, useState } from 'react';
import { MePage, PrivacyPage, track } from './account';
import { useGame } from './net/game';
import { helpShown, roomKeys } from './net/storage';
import type { Problem } from './net/store';
import { markTutorialSeen, Tutorial, tutorialSeen } from './tutorial';
import { Button, Dialog } from './ui/controls';
import { Home } from './ui/Home';
import { GuideDialog, GuidePage } from './ui/Guide';
import { Lobby } from './ui/Lobby';
import { Play } from './ui/Play';
import { go, parseRoute, usePath } from './ui/router';
import { SettingsPanel } from './ui/SettingsPanel';
import { Setup } from './ui/Setup';
import { useMyName } from './ui/useMyName';
import { Connecting, JoinForm, ProblemScreen } from './ui/States';

// What the end of the tutorial offers: a first game, or the way back.
type Finish = 'play' | { text: string; button: string };
const BACK_TO_LOBBY: Finish = { text: 'Now you know how to play. Your room is waiting.', button: 'Back to the lobby' };
const BACK_TO_PAGE: Finish = { text: 'Now you know how to play.', button: 'Done' };
const trackStep = (step: number) => track('tutorial_step', String(step));

export function App() {
  const path = usePath();
  const route = parseRoute(path);
  const room = useGame((s) => s.room);
  const you = useGame((s) => s.you);
  const shown = useGame((s) => s.shown);
  const status = useGame((s) => s.status);
  const blocked = useGame((s) => s.blocked);
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // While we sit in a room, the address is that room. The back button asks
  // before it gives up the seat.
  const roomPath = room && `/r/${room.code}`;
  const wasInRoom = useRef(false);
  useEffect(() => {
    if (roomPath && path !== roomPath) {
      go(roomPath);
      if (wasInRoom.current) setLeaving(true);
    }
    wasInRoom.current = roomPath !== null;
    if (!roomPath) setLeaving(false);
  }, [path, roomPath]);

  // A link or a reload: take the old seat back if this browser has the key.
  const code = route.page === 'room' ? route.code : null;
  useEffect(() => {
    const s = useGame.getState();
    const key = code && roomKeys.get(code);
    if (code && key && !s.room && !s.blocked && s.status === 'idle') s.resumeRoom(code, key);
  }, [code]);

  // Once a day, before a game, for players who have not met the tutorial. Guests
  // on a friend's link are not stopped: the lobby offers the tutorial instead.
  const settingUp = route.page === 'new' && room === null;
  useEffect(() => {
    if (!settingUp || tutorialSeen() || helpShown.isToday()) return;
    helpShown.mark();
    setHelp(true);
  }, [settingUp]);

  const [learning, setLearning] = useState<Finish | null>(null);
  const [myName] = useMyName();
  const learn = (finish: Finish) => {
    track('tutorial_start');
    setHelp(false);
    setLearning(finish);
    history.pushState(null, ''); // so that the back button leaves the tutorial, not the site
  };
  const review = () => learn(room ? BACK_TO_LOBBY : BACK_TO_PAGE);
  // Every way out goes through the history entry of learn(), so none is left
  // behind. `afterwards` runs once we are back.
  const afterwards = useRef<(() => void) | null>(null);
  const closeTutorial = (then: () => void) => {
    afterwards.current = then;
    history.back();
  };
  useEffect(() => {
    if (!learning) return;
    const back = () => {
      const then = afterwards.current ?? (() => track('tutorial_skip'));
      afterwards.current = null;
      markTutorialSeen();
      setLearning(null);
      then();
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [learning]);
  const finishTutorial = () => closeTutorial(() => {
    track('tutorial_finish');
    if (learning !== 'play') return;
    track('bot_game_start', 'easy');
    useGame.getState().createRoom({ type: 'create', mode: 'online', players: 2, name: myName || 'You', bots: ['easy'] }, true);
  });
  // The friends are ready: the real game comes first.
  const started = room?.started ?? false;
  useEffect(() => { if (started && learning) closeTutorial(() => undefined); }, [started]);

  // Rooms and setup pages are not worth a place in a search engine.
  useEffect(() => {
    const page = route.page === 'guide' ? '/how-to-play' : route.page === 'privacy' ? '/privacy' : '/';
    document.querySelector('link[rel=canonical]')?.setAttribute('href', `https://ludo.silentkillerop.me${page}`);
  }, [route.page]);

  const leave = useCallback(() => {
    const game = useGame.getState();
    if (game.room?.started && game.shown?.phase !== 'over') track('game_leave');
    game.leave();
    setLeaving(false);
    go('/', true);
  }, []);
  const askToLeave = () => (shown?.phase === 'over' ? leave() : setLeaving(true));
  const openSettings = () => setSettings(true);

  const screen = () => {
    if (blocked) return <ProblemScreen problem={blocked} code={code} />;
    if (room) {
      return room.started && shown
        ? <Play room={room} view={shown} onLeave={askToLeave} onSettings={openSettings} />
        : <Lobby room={room} onLeave={askToLeave} onLearn={review} onSettings={openSettings} />;
    }
    if (status !== 'idle') return <Connecting />;
    if (route.page === 'room') return <JoinForm code={route.code} />;
    if (route.page === 'new') return <Setup key={route.mode} mode={route.mode} />;
    if (route.page === 'guide') return <GuidePage onLearn={review} />;
    if (route.page === 'me') return <MePage onBack={() => go('/')} onPlay={() => go('/new/bot')} />;
    if (route.page === 'privacy') return <PrivacyPage onBack={() => go('/')} />;
    return <Home onLearn={() => learn('play')} />;
  };

  return (
    <>
      <div inert={learning !== null}>{screen()}</div>
      <NoticeLine />
      {learning && (
        <div className="tutorial">
          <Tutorial
            onFinish={finishTutorial}
            onSkip={() => history.back()}
            onStep={trackStep}
            finish={learning === 'play' ? undefined : learning}
          />
        </div>
      )}
      {settings && <SettingsPanel onClose={() => setSettings(false)} onHelp={() => { setSettings(false); setHelp(true); }} />}
      {help && <GuideDialog onClose={() => setHelp(false)} onLearn={started ? undefined : review} />}
      {leaving && room && (
        <Dialog title="Leave this game?" onClose={() => setLeaving(false)}>
          <p>
            {!room.started ? 'Your seat opens up for someone else.'
              : room.mode === 'local' ? 'The game ends for everyone on this phone.'
              : room.players.some((p) => p.kind === 'human' && p.seat !== you) ? 'A bot takes your seat, and you cannot come back to it.'
              : 'The game ends here, and you cannot come back to it.'}
          </p>
          <div className="dialog-actions">
            <Button autoFocus onClick={() => setLeaving(false)}>Stay</Button>
            <Button fill="red" onClick={leave}>Leave</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

const NOTICES: Partial<Record<Problem, string>> = {
  rate_limited: 'Easy! One thing at a time.',
  not_your_turn: 'Too late, that turn has passed.',
  wrong_phase: 'Too late, the game has moved on.',
  already_placed: 'Your flags are planted already.',
  bad_markers: 'Those cells do not work. Pick three others.',
  illegal_move: 'That move is not possible.',
  not_host: 'Only the host can start.',
};

function NoticeLine() {
  const notice = useGame((s) => s.notice);
  const clear = useGame((s) => s.clearNotice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clear, 3200);
    return () => clearTimeout(t);
  }, [notice, clear]);
  return <div className="notice-line" role="status">{notice && <p key={notice.id}>{NOTICES[notice.code] ?? 'That did not work. Try again.'}</p>}</div>;
}
