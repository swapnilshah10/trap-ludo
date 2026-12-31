import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DailyPage } from '../account';
import { Board, Dice, Emblem, sound, TrapIcon } from '../board';
import { t } from '../i18n';
import { useGame } from '../net/game';
import type { GameView, RoomInfo, Seat, TrapKind } from '../net/protocol';
import { CloseIcon, LeaveIcon, SettingsIcon } from './art/icons';
import { Chat, ChatButton, hasChat } from './Chat';
import { Button, IconButton } from './controls';
import { TRAP_KINDS } from './logic/options';
import { narrate, type Cast, type Story } from './logic/narrate';
import { MARKERS, NO_CHOICE, stepOf, surprise, tapCell, type Choice } from './logic/placement';
import { onlyDie, seatToPlay, usableDice } from './logic/turn';
import { NewVersion } from './NewVersion';
import { Players, RunSoFar } from './Players';
import { Reactions } from './Reactions';
import { Results } from './Results';
import type { Tip } from './logic/tips';
import { BlitzClock, TurnClock } from './Clocks';
import { useCountdown } from './useCountdown';
import { useTableManners } from './useTableManners';
import { useTip } from './useTip';

interface PlayProps { room: RoomInfo; view: GameView; onLeave: () => void; onSettings: () => void }

// The flags of the daily board are his, but he has no seat in the room.
const MILO: Record<Seat, string> = { 2: 'Milo' };

export function Play({ room, view, onLeave, onSettings }: PlayProps) {
  const you = useGame((s) => s.you);
  const cast = useMemo<Cast>(
    () => ({ you, names: { ...MILO, ...Object.fromEntries(room.players.map((p) => [p.seat, p.name])) } }),
    [room.players, you],
  );
  const { daily } = room;
  const over = view.phase === 'over';
  const rolls = view.rolls_total;
  const finished = useMemo(() => (over && daily !== null ? { number: daily, rolls } : null), [over, daily, rolls]);
  if (finished) return <DailyPage onBack={onLeave} onPlay={onLeave} finished={finished} />;
  if (over) return <Results room={room} view={view} cast={cast} onLeave={onLeave} />;
  return <Table room={room} view={view} cast={cast} onLeave={onLeave} onSettings={onSettings} />;
}

function Table({ room, view, cast, onLeave, onSettings }: PlayProps & { cast: Cast }) {
  const { you, names } = cast;
  const latest = useGame((s) => s.latest) ?? view;
  const batch = useGame((s) => s.batch);
  const batchDone = useGame((s) => s.batchDone);
  const gameNo = useGame((s) => s.gameNo);
  const act = useGame((s) => s.act);

  // Pass and play: who has taken the phone, and has the board been laid open?
  const people = room.players.filter((p) => p.kind === 'human');
  const secret = room.mode === 'local' && people.length > 1;
  const [holder, setHolder] = useState('');
  const [openGame, setOpenGame] = useState(view.phase === 'placing' ? 0 : gameNo);

  const hasPlaced = (seat: Seat) => latest.seats.find((s) => s.seat === seat)?.placed ?? false;
  const placer = view.phase === 'placing' && latest.phase === 'placing'
    ? (people.find((p) => (room.mode === 'local' || p.seat === you) && !hasPlaced(p.seat))?.seat ?? null)
    : null;

  const called = (seat: Seat) => names[seat] ?? t('Someone');
  let cover: ReactNode = null;
  let hold = false;
  if (secret && placer !== null && holder !== `${gameNo}/${placer}`) {
    const before = people.filter((p) => hasPlaced(p.seat)).at(-1);
    cover = (
      <Cover
        key={placer}
        seat={placer}
        title={before ? t('Pass the phone to {name}', { name: called(placer) }) : t('{name} goes first', { name: called(placer) })}
        text={before ? t('{name}’s flags are planted. No peeking, {name}.', { name: before.name }) : t('Take the phone and hide your trap. Everyone else, look away.')}
        button={t('I am {name}', { name: called(placer) })}
        onDone={() => setHolder(`${gameNo}/${placer}`)}
      />
    );
  } else if (secret && placer === null && openGame !== gameNo) {
    hold = true;
    cover = (
      <Cover
        key="open"
        seat={view.turn}
        title={t('All traps are set')}
        text={t('Put the phone where everyone can see it. Remember your real one, because the board will not show it.')}
        button={t('Start playing')}
        onDone={() => setOpenGame(gameNo)}
      />
    );
  }

  const [choice, setChoice] = useState<Choice>(NO_CHOICE);
  const [trap, setTrap] = useState<TrapKind>('home');
  const forget = () => { setChoice(NO_CHOICE); setTrap('home'); };
  useEffect(forget, [placer, gameNo]);
  const mixed = view.options.traps === 'mixed';
  const blitz = view.options.length === 'blitz';

  const actor = batch ? null : seatToPlay(room, you, view);
  const actorSeat = actor === null || room.mode !== 'local' ? {} : { seat: actor };
  const [picked, setPicked] = useState<{ view: GameView; die: number } | null>(null);
  const die = actor === null ? null : picked?.view === view ? picked.die : onlyDie(view.legal);
  const acting = useGame((s) => s.acting);
  const online = useGame((s) => s.status) === 'open';
  const ready = actor !== null && !acting && online;
  useTableManners(actor !== null, you, batch);
  const { tip, dismiss } = useTip(view, die, ready && cover === null, names, gameNo);

  const myStep = latest.phase === view.phase && latest.turn === view.turn && (actor !== null || placer !== null);

  return (
    <main className="table">
      <div className="table-in" inert={cover !== null}>
        <Bar view={view} cast={cast} timed={myStep && !(blitz && view.phase !== 'placing')} blitz={blitz} chat={hasChat(room, you)} onLeave={onLeave} onSettings={onSettings} />
        {room.mode === 'daily' ? <RunSoFar view={view} rolls={latest.rolls_total} /> : <Players players={room.players} view={view} you={you} />}
        <div className="board-box">
          <Board
            view={view}
            batch={hold ? null : batch}
            onBatchDone={batchDone}
            me={you}
            names={names}
            moving={ready && view.phase === 'moving' ? { die, onMove: (m) => act({ type: 'move', ...actorSeat, ...m }) } : null}
            placing={placer !== null && cover === null && !acting
              ? { ...choice, seat: placer, ...(mixed ? { trap } : {}), onTapCell: (cell) => setChoice((c) => tapCell(c, cell, view.layout.placeable)) }
              : null}
          />
          <Trouble room={room} you={you} />
        </div>
        {view.phase === 'placing' ? (
          <PlacingDock
            mine={placer !== null}
            waitingFor={room.players.filter((p) => !hasPlaced(p.seat)).map((p) => p.name)}
            choice={choice}
            onChoice={setChoice}
            placeable={view.layout.placeable}
            trap={mixed ? trap : null}
            onTrap={setTrap}
            onConfirm={() => {
              if (placer === null || choice.real === null || choice.cells.length !== MARKERS) return;
              const cells = choice.cells as [number, number, number];
              act({ type: 'place', ...(room.mode === 'local' ? { seat: placer } : {}), cells, real: cells.indexOf(choice.real), ...(mixed ? { trap } : {}) });
              forget(); // the secret leaves this screen with the message
            }}
          />
        ) : (
          <GameDock
            view={view}
            cast={cast}
            canRoll={ready && view.phase === 'rolling'}
            mine={actor !== null}
            die={die}
            onRoll={() => act({ type: 'roll', ...actorSeat })}
            onDie={(d) => setPicked({ view, die: d })}
            stickers={hasChat(room, you)}
            hurry={blitz && myStep && ready}
            tip={tip}
            onDismissTip={dismiss}
          />
        )}
      </div>
      {cover}
      <Chat room={room} you={you} yourTurn={actor !== null || (placer !== null && !acting)} />
    </main>
  );
}

interface BarProps { view: GameView; cast: Cast; timed: boolean; blitz: boolean; chat: boolean; onLeave: () => void; onSettings: () => void }

const CLOCK_FROM = 10; // seconds left; before that a clock only makes people nervous

// `timed`: the clock runs for this player, and the board has caught up with it.
function Bar({ view, cast, timed, blitz, chat, onLeave, onSettings }: BarProps) {
  const deadline = useGame((s) => s.deadline);
  const seconds = useCountdown(deadline);
  const lastRound = useGame((s) => s.lastRound) && view.phase !== 'placing';
  const title = view.phase === 'placing' ? t('Hide your trap')
    : lastRound ? t('Last round!')
    : view.turn === cast.you ? t('Your turn')
    : t('{name}’s turn', { name: cast.names[view.turn] ?? t('Someone') });
  return (
    <header className="bar">
      <IconButton label={t('Leave the game')} onClick={onLeave}><LeaveIcon /></IconButton>
      <h1 className={lastRound ? 'last-round' : ''}>{title}</h1>
      {blitz && view.phase !== 'placing' && !lastRound && <BlitzClock />}
      {timed && seconds !== null && seconds <= CLOCK_FROM && (
        <span className={`clock${seconds <= 5 ? ' late' : ''}`} role="timer" aria-label={t('{n} seconds left', { n: seconds })}>{seconds}</span>
      )}
      {chat && <ChatButton />}
      <IconButton label={t('Settings and help')} onClick={onSettings}><SettingsIcon /></IconButton>
    </header>
  );
}

// Lost connection or autopilot, laid over the top of the board.
function Trouble({ room, you }: { room: RoomInfo; you: Seat | null }) {
  const status = useGame((s) => s.status);
  const failedTries = useGame((s) => s.failedTries);
  const takeOver = useGame((s) => s.takeOver);
  const autopilot = room.players.some((p) => p.seat === you && p.autopilot);
  const outdated = useGame((s) => s.outdated);
  if (status !== 'open') {
    return <p className="trouble" role="alert">{failedTries > 3 ? t('Still no connection. Check your internet.') : t('Lost the connection. Getting you back…')}</p>;
  }
  if (outdated) return <div className="trouble plain"><NewVersion urgentOnly /></div>;
  if (!autopilot) return null;
  return (
    <div className="trouble" role="alert">
      <span>{t('A bot is playing for you.')}</span>
      <Button fill="gold" onClick={takeOver}>{t('I’m back')}</Button>
    </div>
  );
}

interface PlacingDockProps {
  mine: boolean;
  waitingFor: string[];
  choice: Choice;
  onChoice: (c: Choice) => void;
  placeable: number[];
  trap: TrapKind | null; // null: a classic game, nothing to choose
  onTrap: (kind: TrapKind) => void;
  onConfirm: () => void;
}

function PlacingDock({ mine, waitingFor, choice, onChoice, placeable, trap, onTrap, onConfirm }: PlacingDockProps) {
  if (!mine) {
    return (
      <section className="dock placing" aria-label={t('Your flags')}>
        <p className="hint" role="status">{waitingFor.length > 0 ? t('Waiting for {names}', { names: waitingFor.join(', ') }) : t('Here we go')}</p>
      </section>
    );
  }
  const step = stepOf(choice);
  const left = MARKERS - choice.cells.length;
  const hint = {
    pick: left === MARKERS ? t('Plant 3 flags on cells with a plus') : left === 1 ? t('1 more flag to plant') : t('{n} more flags to plant', { n: left }),
    arm: t('Now tap the one with the real trap'),
    confirm: trap ? t('What does your trap do?') : t('Trap set! Tap Hide them'),
  }[step];
  const kind = TRAP_KINDS.find((k) => k.kind === trap);
  return (
    <section className="dock placing" aria-label={t('Plant your flags')}>
      <p className="hint" role="status">{hint}</p>
      {kind && step === 'confirm' && (
        <fieldset className="kinds">
          <legend className="sr-only">{t('What does your trap do?')}</legend>
          <div>
            {TRAP_KINDS.map((k) => (
              <label key={k.kind} className={k === kind ? 'on' : ''}>
                <input type="radio" name="trap" checked={k === kind} onChange={() => { sound.tap(); onTrap(k.kind); }} />
                <TrapIcon kind={k.kind} size={26} />
                <span>{k.name}</span>
              </label>
            ))}
          </div>
          <p role="status">{kind.about}</p>
        </fieldset>
      )}
      <div className="dock-row">
        {choice.cells.length === 0
          ? <Button key="surprise" onClick={() => onChoice(surprise(placeable))}>{t('Surprise me')}</Button>
          : <Button key="clear" onClick={() => onChoice(NO_CHOICE)}>{t('Start again')}</Button>}
        {step === 'confirm' && <Button fill="gold" onClick={onConfirm}>{t('Hide them')}</Button>}
      </div>
    </section>
  );
}

interface GameDockProps {
  view: GameView;
  cast: Cast;
  canRoll: boolean;
  mine: boolean;
  die: number | null;
  onRoll: () => void;
  onDie: (die: number) => void;
  stickers: boolean;
  hurry: boolean; // blitz: my turn ends soon if I do nothing
  tip: Tip | null;
  onDismissTip: () => void;
}

const VERDICT_MS = 3800;

// News about the player stays long enough to read, even if a bot moves on.
function useNews(story: Story): Story {
  const [kept, setKept] = useState<Story | null>(null);
  useEffect(() => { if (story.verdict) setKept(story); }, [story]);
  useEffect(() => {
    if (!kept) return;
    const timer = setTimeout(() => setKept(null), VERDICT_MS);
    return () => clearTimeout(timer);
  }, [kept]);
  return story.verdict ? story : kept ?? story;
}

function GameDock({ view, cast, canRoll, mine, die, onRoll, onDie, stickers, hurry, tip, onDismissTip }: GameDockProps) {
  const lastDone = useGame((s) => s.lastDone);
  const batch = useGame((s) => s.batch);
  const roll = useGame((s) => s.roll);
  const story = useMemo(() => narrate(lastDone?.events ?? [], lastDone?.view ?? view, cast), [lastDone, cast]);
  const news = useNews(story);
  const isBonus = mine && view.phase === 'rolling' && view.rolls_used > 0;
  const hint =
    !mine ? ''
    : isBonus ? t('Bonus roll!')
    : view.phase === 'rolling' ? t('Roll the dice')
    : die === null ? t('Pick one die')
    : t('Tap a token to move it');

  // Dice in hand: while they tumble, and while this screen picks one. In
  // between, the component keeps the last roll on the table by itself.
  const rolling = batch?.events.some((e) => e.type === 'rolled') ? batch.view : null;
  const picking = mine && view.phase === 'moving' ? view : null;
  const dice = rolling ? roll?.dice ?? null : picking?.dice ?? null;

  return (
    <section className="dock" aria-label={t('Dice')}>
      {hurry && <TurnClock />}
      {/* One message at a time: a tip, else what just happened to the player,
          else what to do now, else what the others do. */}
      {tip ? (
        <div className="tip" role="note">
          <p>{tip.text}</p>
          <IconButton label={t('Close the tip')} onClick={onDismissTip}><CloseIcon size={16} /></IconButton>
        </div>
      ) : news.verdict ? <p className="hint news" key={news.headline}>{news.headline}</p>
        : mine ? <p className={`hint${isBonus ? ' bonus' : ''}`}>{hint}</p>
        : <p className="ticker">{news.headline}</p>}
      <div className="dock-row">
        {stickers && <Reactions />}
        <Dice
          dice={dice}
          seat={canRoll ? view.turn : roll?.seat ?? view.turn}
          canRoll={canRoll}
          onRoll={onRoll}
          usable={usableDice((rolling ?? picking)?.legal ?? [])}
          selected={die}
          onSelect={onDie}
        />
      </div>
      <p className="sr-only" aria-live="polite">{story.full} {mine ? hint : ''} {tip?.text}</p>
    </section>
  );
}

interface CoverProps { seat: Seat; title: string; text: string; button: string; onDone: () => void }

const Cover = ({ seat, title, text, button, onDone }: CoverProps) => (
  <div className="cover" role="dialog" aria-modal="true" aria-labelledby="cover-title">
    <div className="label">
      <Emblem seat={seat} size={128} />
      <h1 id="cover-title">{title}</h1>
      <p>{text}</p>
      <Button fill="gold" className="wide big" autoFocus onClick={onDone}>{button}</Button>
    </div>
  </div>
);
