import { useState, type FormEvent } from 'react';
import { track } from '../account';
import { Emblem } from '../board';
import { t } from '../i18n';
import { useGame } from '../net/game';
import { BackIcon } from './art/icons';
import { Button, Choice, IconButton, NameField } from './controls';
import { CLASSIC, optionsOn, PIECES } from './logic/options';
import { botRange, changeDraft, createMessage, fitBots, SEATS, type Count, type Draft } from './logic/setup';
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
let kept: Draft = { players: 2, bots: 0, level: 'easy', names: [], options: CLASSIC };

export function Setup({ mode }: { mode: NewMode }) {
  const [draft, setDraft] = useState(() => fitBots(mode, kept));
  const [myName, setMyName] = useMyName();
  const online = useOnline();
  const change = (part: Partial<Draft>) => {
    kept = changeDraft(mode, draft, part);
    setDraft(kept);
  };
  const { players, bots, options } = draft;
  // The Hard bot thinks on the server, and it is no better than Medium at
  // anything but the classic game.
  const hard = online && optionsOn(options).length === 0 && options.pieces === 2;
  const levels = LEVELS.filter((l) => hard || l.value !== 'hard');
  const levelInfo = levels.find((l) => l.value === draft.level) ?? levels.at(-1)!;
  const level = levelInfo.value;
  const names = [myName, ...draft.names.slice(1)];
  const [minBots, maxBots] = botRange(mode, players);
  const seats = SEATS[players];
  const people = players - bots;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!online) track('offline_game_start', mode === 'bot' ? level : 'local');
    else if (mode === 'bot') track('bot_game_start', level);
    else track(mode === 'local' ? 'local_game_start' : 'room_create');
    useGame.getState().createRoom(createMessage(mode, { ...draft, level, names }), mode !== 'friends');
  };

  if (mode === 'friends' && !online) {
    return <NeedsConnection text={t('Friends join over the internet, and this device is offline. These two work right now.')} />;
  }

  return (
    <main className="page">
      <form className="label setup" onSubmit={submit}>
        <header className="page-head">
          <IconButton label={t('Back')} onClick={() => go('/')}><BackIcon /></IconButton>
          <h1>{TITLES[mode]}</h1>
        </header>

        <div className="setup-options">
          {!online && <p className="offline-note">{t('You are offline. The game runs on this device and is not saved in your history.')}</p>}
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
                <Emblem seat={seat} size={40} />
                {editable ? (
                  <NameField
                    label={mode === 'local' ? player : t('Your name')}
                    value={names[i] ?? ''}
                    placeholder={mode === 'local' ? player : t('Type a name')}
                    onChange={(v) => {
                      if (i === 0) return setMyName(v);
                      const next = Array.from({ length: 4 }, (_, k) => names[k] ?? '');
                      next[i] = v;
                      change({ names: next });
                    }}
                  />
                ) : (
                  <span className="seat-note">{isBot ? levelInfo.bot : t('A friend with your link')}</span>
                )}
              </li>
            );
          }}
        </Seats>

        <Button type="submit" fill="gold" className="wide big">{mode === 'friends' ? t('Open the room') : t('Start')}</Button>
      </form>
    </main>
  );
}
