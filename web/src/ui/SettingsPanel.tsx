import { useState } from 'react';
import { sound } from '../board';
import { useGame } from '../net/game';
import { Button, Dialog } from './controls';

const Switch = ({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) => (
  <label className="switch">
    <span>{label}{note && <small>{note}</small>}</span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

export function SettingsPanel({ onClose, onHelp }: { onClose: () => void; onHelp: () => void }) {
  const settings = useGame((s) => s.settings);
  const change = useGame((s) => s.change);
  const [soundOn, setSoundOn] = useState(sound.isEnabled);
  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="switches">
        <Switch label="Sound" on={soundOn} onChange={(on) => { sound.setEnabled(on); setSoundOn(on); if (on) sound.tap(); }} />
        {'vibrate' in navigator && (
          <Switch label="Vibration" note="On your turn and in a trap" on={settings.vibrate} onChange={(vibrate) => change({ vibrate })} />
        )}
        <Switch label="Stickers and chat bubbles" note="On the table during a game" on={settings.pops} onChange={(pops) => change({ pops })} />
      </div>
      <Button onClick={onHelp}>How to play</Button>
    </Dialog>
  );
}
