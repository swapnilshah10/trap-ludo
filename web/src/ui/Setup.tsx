import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { track } from '../account';
import { Emblem, sound } from '../board';
import { t } from '../i18n';
import { OFFLINE } from '../itch';
import { useGame } from '../net/game';
import { BackIcon } from './art/icons';
import { Button, Choice, IconButton, NameField } from './controls';
import { PIECES } from './logic/options';
import { BOT_NAMES, botRange, changeDraft, createMessage, firstDraft, hardHelps, nextSeat, SEATS, type Count, type Draft } from './logic/setup';
import { OptionsRow } from './Options';
import { go, type NewMode } from './router';
import { Seats } from './Seats';
import { NeedsConnection } from './States';
import { useMyName } from './useMyName';
import { useOnline } from './useOnline';

const TITLES: Record<NewMode, string> = { friends: t('Play with friends'), local: t('Pass and play'), bot: t('Play a bot') };
const LEVELS = [
  { value: 'easy', label: t('Easy'), bot: t('Easy bot'), about: t('Relaxed and careless. Best for your first game.') },
  { value: 'medium', label: t('Medium'), bot: t('Medium bot'), about: t('Moves well and plays with care.') },
  { value: 'hard', label: t('Hard'), bot: t('Hard bot'), about: t('Plans ahead and looks for the safest way.') },
] as const;

// Kept here so that a failed connection does not wipe the form.
const kept: Partial<Record<NewMode, Draft>> = {};

export function Setup({ mode }: { mode: NewMode }) {
  const [draft, setDraft] = useState(() => kept[mode] ?? firstDraft(mode));
  const [myName, setMyName] = useMyName();
  const online = useOnline() && !OFFLINE; // in the offline builds every game runs in the page
  const change = (part: Partial<Draft>) => {
    const next = changeDraft(mode, draft, part);
    kept[mode] = next;
    setDraft(next);
  };
  const { players, bots, options } = draft;
  // The Hard bot thinks on the server.
  const hard = online && hardHelps(options);
  const levels = LEVELS.filter((l) => hard || l.value !== 'hard');
  const levelInfo = levels.find((l) => l.value === draft.level) ?? levels.at(-1)!;
  const level = levelInfo.value;
  const names = [myName, ...draft.names.slice(1)];
  const [minBots, maxBots] = botRange(mode, players);
  const seats = (mode === 'local' && draft.seats) || SEATS[players];
  const people = players - bots;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!online) track('offline_game_start', mode === 'bot' ? level : 'local');
    else if (mode === 'bot') track('bot_game_start', level);
    else track(mode === 'local' ? 'local_game_start' : 'room_create');
    useGame.getState().createRoom(createMessage(mode, { ...draft, level, names }), mode !== 'friends');
  };

  // Playgama's frame on Android and desktop has no `allow-forms`: Chrome then
  // drops a form's submit without an event. So nothing here submits the form.
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type === 'text') submit(e);
  };

  if (mode === 'friends' && !online) {
    return <NeedsConnection text={t('Friends join over the internet, and this device is offline. These two work right now.')} />;
  }

  return (
    <main className="page">
      <form className="label setup" onSubmit={submit} onKeyDown={onEnter}>
        <header className="page-head">
          <IconButton label={t('Back')} onClick={() => go('/')}><BackIcon /></IconButton>
          <h1>{TITLES[mode]}</h1>
        </header>

        <div className="setup-options">
          <Choice
            legend={t('Players')}
            value={players}
            options={([2, 3, 4] as const).map((n) => ({ value: n, label: String(n) }))}
            onChange={(n: Count) => change({ players: n })}
          />
          <Choice
            legend={t('Pieces')}
            value={options.pieces}
            options={PIECES.map((n) => ({ value: n, label: String(n) }))}
            onChange={(pieces) => change({ options: { ...options, pieces } })}
          />
          {maxBots > minBots && (
            <Choice
              legend={t('How many are bots?')}
              value={bots}
              options={Array.from({ length: maxBots + 1 }, (_, n) => ({ value: n, label: n === 0 ? t('None') : String(n) }))}
              onChange={(n) => change({ bots: n })}
            />
          )}
          {bots > 0 && (
            <div>
              <Choice legend={bots === 1 ? t('Bot level') : t('Level of the bots')} value={level} options={[...levels]} onChange={(l) => change({ level: l })} />
              <p className="about" role="status">{levelInfo.about}</p>
            </div>
          )}
          <OptionsRow options={options} onChange={(o) => change({ options: o })} />
        </div>

        <Seats seats={seats} teams={options.teams} you={mode === 'local' ? null : 0} label={t('Seats')}>
          {(seat) => {
            const i = seats.indexOf(seat);
            const isBot = i >= people;
            const editable = i === 0 || (mode === 'local' && !isBot);
            const player = t('Player {n}', { n: i + 1 });
            return (
              <li>
                {mode === 'local' ? (
                  <button type="button" className="icon-btn pick-animal" aria-label={t('Change the animal of {name}', { name: names[i]?.trim() || player })} onClick={() => { sound.tap(); change({ seats: nextSeat(seats, i) }); }}>
                    <Emblem seat={seat} size={40} />
                  </button>
                ) : <Emblem seat={seat} size={40} />}
                {editable ? (
                  <NameField
                    label={mode === 'local' ? player : t('Your name')}
                    value={names[i] ?? ''}
                    placeholder={mode === 'local' ? player : mode === 'bot' ? t('Name, or stay “You”') : t('Name, or “Player 1”')}
                    onChange={(v) => {
                      if (i === 0) return setMyName(v);
                      const next = Array.from({ length: 4 }, (_, k) => names[k] ?? '');
                      next[i] = v;
                      change({ names: next });
                    }}
                  />
                ) : (
                  <span className="seat-note">{isBot ? `${BOT_NAMES[i]} · ${levelInfo.bot}` : t('A friend with your link')}</span>
                )}
              </li>
            );
          }}
        </Seats>

        {/* Only where there is room for it without scrolling. */}
        {mode === 'local' && players === 2 && <p className="name-note">{t('Tap an animal to change it.')}</p>}

        <Button fill="gold" className="wide big" onClick={submit}>{mode === 'friends' ? t('Open the room') : t('Start')}</Button>
      </form>
    </main>
  );
}
