import { useCallback, useEffect, useRef, useState } from 'react';
import { DailyPage, MePage, PrivacyPage, track } from './account';
import { t } from './i18n';
import { useGame } from './net/game';
import { dailyRunning, helpShown, roomKeys } from './net/storage';
import type { Problem } from './net/store';
import { replayEarlyTap } from './seo/earlyTap';
import { DAILY, GUIDE, HOME, ORIGIN, PRIVACY } from './seo/site';
import { keptLesson, markTutorialSeen, Tutorial, tutorialSeen } from './tutorial';
import { Button, Dialog } from './ui/controls';
import { Home } from './ui/Home';
import { GuideDialog, GuidePage } from './ui/Guide';
import { Lobby } from './ui/Lobby';
import { Play } from './ui/Play';
import { firstDraft } from './ui/logic/setup';
import { go, parseRoute, usePath } from './ui/router';
import { SettingsPanel } from './ui/SettingsPanel';
import { Setup } from './ui/Setup';
import { useMyName } from './ui/useMyName';
import { Connecting, JoinForm, ProblemScreen } from './ui/States';

// What the end of the tutorial offers: a first game, or the way back.
type Finish = 'play' | { text: string; button: string };
const BACK_TO_LOBBY: Finish = { text: t('Now you know how to play. Your room is waiting.'), button: t('Back to the lobby') };
const BACK_TO_PAGE: Finish = { text: t('Now you know how to play.'), button: t('Done') };
const trackStep = (step: number) => track('tutorial_step', String(step));

export function App() {
  const path = usePath();
  const route = parseRoute(path);
  const room = useGame((s) => s.room);
  const you = useGame((s) => s.you);
  const shown = useGame((s) => s.shown);
  const finished = useGame((s) => s.you !== null && (s.latest?.ranking.includes(s.you) ?? false));
  const status = useGame((s) => s.status);
  const blocked = useGame((s) => s.blocked);
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // While we sit in a room, the address is that room. The back button asks
  // before it gives up the seat.
  const roomPath = room && (room.mode === 'daily' ? '/daily' : `/r/${room.code}`);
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
    keptLesson.set(finish === BACK_TO_LOBBY ? null : { end: finish === 'play' ? 'play' : 'page' });
    history.pushState({ path, lesson: true }, ''); // so that the back button leaves the tutorial, not the site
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
      keptLesson.set(null);
      setLearning(null);
      then();
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [learning]);
  // A reload in the middle of the lesson opens it again.
  useEffect(() => {
    const kept = keptLesson.get();
    if (!kept) return;
    if (!history.state?.lesson) history.pushState({ path, lesson: true }, '');
    setLearning(kept.end === 'play' ? 'play' : BACK_TO_PAGE);
  }, []);
  const finishTutorial = () => closeTutorial(() => {
    track('tutorial_finish');
    if (learning !== 'play') return;
    track('bot_game_start', 'easy');
    useGame.getState().createRoom({ type: 'create', mode: 'online', players: 2, name: myName || t('You'), bots: ['easy'], options: firstDraft('bot').options }, true);
  });
  // The friends are ready: the real game comes first.
  const started = room?.started ?? false;
  useEffect(() => { if (started && learning) closeTutorial(() => undefined); }, [started]);

  useEffect(replayEarlyTap, []);
  useEffect(() => {
    const page = { guide: GUIDE, privacy: PRIVACY, daily: DAILY }[route.page as string] ?? HOME;
    document.title = page === GUIDE ? t('How to play Trap Ludo: rules in 11 steps') : page.title;
    document.querySelector('link[rel=canonical]')?.setAttribute('href', ORIGIN + page.path);
  }, [route.page]);

  const leave = useCallback(() => {
    const game = useGame.getState();
    if (game.room?.started && game.shown?.phase !== 'over') track('game_leave');
    dailyRunning.set(false);
    game.leave();
    setLeaving(false);
    go('/', true);
  }, []);
  // The run of today is finished already: its page shows the result.
  useEffect(() => {
    if (blocked !== 'already_played') return;
    useGame.getState().clearBlocked();
    go('/daily', true);
  }, [blocked]);
  const playDaily = () => {
    track('daily_start');
    useGame.getState().playDaily(myName.trim() || t('Player'));
  };

  // A reload in the middle of today's run goes straight on with it. The daily
  // page keeps its address, so the tab itself has to remember that it was playing.
  const running = room?.mode === 'daily' ? shown?.phase !== 'over' : null;
  useEffect(() => {
    if (running === null) {
      if (route.page === 'daily' && dailyRunning.get()) playDaily();
    } else dailyRunning.set(running);
  }, [running]);

  // While we ask whether to leave, nobody plays on, if nobody else waits.
  const alone = !!room?.started && room.mode !== 'daily'
    && (room.mode === 'local' || room.players.every((p) => p.seat === you || p.kind === 'bot'));
  useEffect(() => {
    if (!leaving || !alone) return;
    useGame.getState().hold(true);
    return () => useGame.getState().hold(false);
  }, [leaving, alone]);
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
    if (route.page === 'daily') return <DailyPage onBack={() => go('/')} onPlay={playDaily} />;
    if (route.page === 'privacy') return <PrivacyPage onBack={() => go('/')} />;
    return <Home onLearn={() => learn('play')} onSettings={openSettings} />;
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
      {settings && (
        <SettingsPanel
          onClose={() => setSettings(false)}
          onHelp={() => { setSettings(false); setHelp(true); }}
          onLearn={started ? undefined : () => { setSettings(false); review(); }}
        />
      )}
      {help && <GuideDialog onClose={() => setHelp(false)} onLearn={started ? undefined : review} />}
      {leaving && room && (
        <Dialog title={room.mode === 'daily' ? t('Take a break?') : t('Leave this game?')} onClose={() => setLeaving(false)}>
          <p>
            {room.mode === 'daily' ? t('Your run is kept. You can go on until the next board comes.')
              : !room.started ? t('Your seat opens up for someone else.')
              : room.mode === 'local' ? t('The game ends for everyone on this phone.')
              : finished ? t('Your place is safe, but you cannot come back to this game.')
              : room.players.some((p) => p.kind === 'human' && p.seat !== you) ? t('A bot takes your seat, and you cannot come back to it.')
              : t('The game ends here, and you cannot come back to it.')}
          </p>
          <div className="dialog-actions">
            <Button autoFocus onClick={() => setLeaving(false)}>{t('Stay')}</Button>
            <Button fill="red" onClick={leave}>{t('Leave')}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

const NOTICES: Partial<Record<Problem, string>> = {
  rate_limited: t('Easy! One thing at a time.'),
  not_your_turn: t('Too late, that turn has passed.'),
  wrong_phase: t('Too late, the game has moved on.'),
  already_placed: t('Your trap is hidden already.'),
  bad_trap: t('That cell does not work. Pick another one.'),
  illegal_move: t('That move is not possible.'),
  not_host: t('Only the host can do that.'),
};

function NoticeLine() {
  const notice = useGame((s) => s.notice);
  const clear = useGame((s) => s.clearNotice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(clear, 3200);
    return () => clearTimeout(timer);
  }, [notice, clear]);
  return <div className="notice-line" role="status">{notice && <p key={notice.id}>{NOTICES[notice.code] ?? t('That did not work. Try again.')}</p>}</div>;
}
