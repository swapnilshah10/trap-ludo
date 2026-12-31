import { useState, type FormEvent } from 'react';
import { Emblem } from '../board';
import { track } from '../account';
import { useGame } from '../net/game';
import { BackIcon } from './art/icons';
import { Button, Choice, IconButton, NameField } from './controls';
import { botRange, createMessage, fitBots, SEATS, type Count, type Draft } from './logic/setup';
import { go, type NewMode } from './router';
import { useMyName } from './useMyName';

const TITLES: Record<NewMode, string> = { friends: 'Play with friends', local: 'Pass and play', bot: 'Play a bot' };
const LEVELS = [
  { value: 'easy', label: 'Easy', about: 'Relaxed and careless. Best for your first game.' },
  { value: 'medium', label: 'Medium', about: 'Moves well and keeps away from flags.' },
  { value: 'hard', label: 'Hard', about: 'Plans ahead and weighs up every flag.' },
] as const;

// Kept here so that a failed connection does not wipe the form.
let kept: Draft = { players: 2, bots: 0, level: 'easy', names: [] };

export function Setup({ mode }: { mode: NewMode }) {
  const [draft, setDraft] = useState(() => fitBots(mode, kept));
  const [myName, setMyName] = useMyName();
  const change = (part: Partial<Draft>) => {
    kept = fitBots(mode, { ...draft, ...part });
    setDraft(kept);
  };
  const { players, bots, level } = draft;
  const names = [myName, ...draft.names.slice(1)];
  const levelInfo = LEVELS.find((l) => l.value === level)!;
  const [minBots, maxBots] = botRange(mode, players);
  const seats = SEATS[players];
  const people = players - bots;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'bot') track('bot_game_start', level);
    else track(mode === 'local' ? 'local_game_start' : 'room_create');
    useGame.getState().createRoom(createMessage(mode, { ...draft, names }), mode !== 'friends');
  };

  return (
    <main className="page">
      <form className="label setup" onSubmit={submit}>
        <header className="page-head">
          <IconButton label="Back" onClick={() => go('/')}><BackIcon /></IconButton>
          <h1>{TITLES[mode]}</h1>
        </header>

        <div className="setup-options">
          <Choice
            legend="Players"
            value={players}
            options={([2, 3, 4] as const).map((n) => ({ value: n, label: String(n) }))}
            onChange={(n: Count) => change({ players: n })}
          />
          {maxBots > minBots && (
            <Choice
              legend="How many are bots?"
              value={bots}
              options={Array.from({ length: maxBots + 1 }, (_, n) => ({ value: n, label: n === 0 ? 'None' : String(n) }))}
              onChange={(n) => change({ bots: n })}
            />
          )}
          {bots > 0 && (
            <div>
              <Choice legend={bots === 1 ? 'Bot level' : 'Level of the bots'} value={level} options={[...LEVELS]} onChange={(l) => change({ level: l })} />
              <p className="about" role="status">{levelInfo.about}</p>
            </div>
          )}
        </div>

        <ul className="seats" aria-label="Seats">
          {seats.map((seat, i) => {
            const isBot = i >= people;
            const editable = i === 0 || (mode === 'local' && !isBot);
            return (
              <li key={seat}>
                <Emblem seat={seat} size={40} />
                {editable ? (
                  <NameField
                    label={mode === 'local' ? `Player ${i + 1}` : 'Your name'}
                    value={names[i] ?? ''}
                    placeholder={mode === 'local' ? `Player ${i + 1}` : 'Type a name'}
                    onChange={(v) => {
                      if (i === 0) return setMyName(v);
                      const next = Array.from({ length: 4 }, (_, k) => names[k] ?? '');
                      next[i] = v;
                      change({ names: next });
                    }}
                  />
                ) : (
                  <span className="seat-note">{isBot ? `${levelInfo.label} bot` : 'A friend with your link'}</span>
                )}
              </li>
            );
          })}
        </ul>

        <Button type="submit" fill="gold" className="wide big">{mode === 'friends' ? 'Open the room' : 'Start'}</Button>
      </form>
    </main>
  );
}
