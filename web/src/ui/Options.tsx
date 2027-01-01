// The room options: one calm row in the setup, everything else in a dialog.
import { useState } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import type { Options, Seat } from '../net/protocol';
import { NextIcon } from './art/icons';
import { Button, Dialog, Switch } from './controls';
import { CLASSIC, optionList, optionsOn, piecesText, type OptionInfo } from './logic/options';

const flip = (o: Options, key: keyof Options, on: boolean): Options => ({
  ...o,
  ...(key === 'length' ? { length: on ? 'blitz' : 'normal' } : key === 'teams' ? { teams: on } : { traps: on ? 'mixed' : 'classic' }),
});

const Row = ({ on, onClick }: { on: OptionInfo[]; onClick: () => void }) => (
  <button type="button" className="option-row" aria-haspopup="dialog" onClick={onClick}>
    <span>{t('Game options')}</span>
    <strong>{on.length === 0 ? t('Classic') : on.map((o) => o.name).join(', ')}</strong>
    <NextIcon size={18} />
  </button>
);

export function OptionsRow({ options, onChange }: { options: Options; onChange: (o: Options) => void }) {
  const [open, setOpen] = useState(false);
  const on = optionsOn(options);
  return (
    <>
      <Row on={on} onClick={() => setOpen(true)} />
      {open && (
        <Dialog title={t('Game options')} onClose={() => setOpen(false)}>
          <div className="switches options">
            {optionList(options).map((o) => (
              <Switch key={o.key} label={o.name} note={o.needs ? `${o.about} ${o.needs}` : o.about} on={o.on} onChange={(value) => onChange(flip(options, o.key, value))} />
            ))}
          </div>
          <div className="dialog-actions">
            <Button disabled={on.length === 0} onClick={() => onChange({ ...CLASSIC, pieces: options.pieces })}>{t('Classic')}</Button>
            <Button fill="gold" onClick={() => setOpen(false)}>{t('Done')}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** What everybody in the lobby should know before the start. Nothing for a classic game. */
export function OptionNotes({ options }: { options: Options }) {
  const on = optionsOn(options);
  const [open, setOpen] = useState(false);
  const pieces = options.pieces === 2 ? null : <p className="pieces-note"><strong>{piecesText(options.pieces)}</strong></p>;
  if (on.length === 0) return pieces;
  const notes = <ul className="option-notes" aria-label={t('Game options')}>{on.map((o) => <li key={o.key}><strong>{o.name}</strong> {o.about}</li>)}</ul>;
  if (on.length === 1) return <>{pieces}{notes}</>;
  return (
    <>
      {pieces}
      <Row on={on} onClick={() => setOpen(true)} />
      {open && <Dialog title={t('Game options')} onClose={() => setOpen(false)}>{notes}</Dialog>}
    </>
  );
}

/** Seats in the order they are shown: partners next to each other, our team first. */
export function teamOrder(you: Seat | null): Seat[] {
  return you !== null && you % 2 === 1 ? [1, 3, 0, 2] : [0, 2, 1, 3];
}

export const TeamHead = ({ seats, title }: { seats: [Seat, Seat]; title: string }) => (
  <h2 className="team-head">
    <Emblem seat={seats[0]} size={22} /><Emblem seat={seats[1]} size={22} />
    <span>{title}</span>
  </h2>
);
