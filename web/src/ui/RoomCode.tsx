import { useState, type FormEvent } from 'react';
import { track } from '../account';
import { t } from '../i18n';
import { useGame } from '../net/game';
import { roomKeys } from '../net/storage';
import { Button, Dialog } from './controls';
import { CODE_LENGTH, readCode } from './logic/code';
import { go } from './router';

// For a code that was read out loud or sent without its link.
export function RoomCode({ name, onClose }: { name: string; onClose: () => void }) {
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.length < CODE_LENGTH) return;
    go(`/r/${code}`);
    // A seat we hold already is taken back by the room page, and a player
    // without a name is asked for one there.
    if (roomKeys.get(code) || !name.trim() || !navigator.onLine) return;
    track('room_join');
    useGame.getState().joinRoom(code, name.trim());
  };
  return (
    <Dialog title={t('Join a room')} onClose={onClose}>
      <form className="room-code" onSubmit={submit}>
        <label className="field">
          <span>{t('Room code, 5 letters')}</span>
          <input
            type="text"
            value={code}
            data-autofocus
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(e) => setCode(readCode(e.target.value))}
          />
        </label>
        <Button type="submit" fill="gold" className="wide big" disabled={code.length < CODE_LENGTH}>{t('Join')}</Button>
      </form>
    </Dialog>
  );
}
