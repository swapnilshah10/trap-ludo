import { useState } from 'react';
import { track } from '../account';
import { sound } from '../board';
import { language, LANGUAGES, setLanguage, t, type Language } from '../i18n';
import { useGame } from '../net/game';
import type { ThemeChoice } from '../net/storage';
import { InstallButton } from '../pwa/InstallHint';
import { useInstall } from '../pwa/install';
import { Button, Choice, Dialog, Switch } from './controls';
import { chooseTheme, useTheme } from './theme';

const LANGUAGE_CHOICES = (Object.keys(LANGUAGES) as Language[]).map((value) => ({ value, label: LANGUAGES[value], lang: value }));

export function SettingsPanel({ onClose, onHelp, onLearn }: { onClose: () => void; onHelp: () => void; onLearn?: () => void }) {
  const settings = useGame((s) => s.settings);
  const change = useGame((s) => s.change);
  const theme = useTheme((s) => s.choice);
  const [soundOn, setSoundOn] = useState(sound.isEnabled);
  const installable = useInstall((s) => s.way) !== null;
  return (
    <Dialog title={t('Settings')} onClose={onClose}>
      <Choice
        legend={t('Look')}
        value={theme}
        options={[{ value: 'auto' as ThemeChoice, label: t('Auto') }, { value: 'light', label: t('Light') }, { value: 'dark', label: t('Dark') }]}
        onChange={chooseTheme}
      />
      {/* The page starts again in the new language. A game goes on where it was. */}
      <Choice
        legend={t('Language')}
        value={language()}
        options={LANGUAGE_CHOICES}
        onChange={(next) => { track('language', next); setLanguage(next); }}
      />
      <div className="switches">
        <Switch label={t('Sound')} on={soundOn} onChange={(on) => { sound.setEnabled(on); setSoundOn(on); if (on) sound.tap(); }} />
        {'vibrate' in navigator && (
          <Switch label={t('Vibration')} note={t('On your turn and in a trap')} on={settings.vibrate} onChange={(vibrate) => change({ vibrate })} />
        )}
        <Switch label={t('Stickers and chat bubbles')} note={t('On the table during a game')} on={settings.pops} onChange={(pops) => change({ pops })} />
      </div>
      <div className={onLearn ? 'dialog-actions' : 'dialog-single'}>
        <Button onClick={onHelp}>{t('How to play')}</Button>
        {/* Not during a game: the clock would run on. */}
        {onLearn && <Button onClick={onLearn}>{t('Tutorial')}</Button>}
      </div>
      {installable && <div className="dialog-single"><InstallButton /></div>}
    </Dialog>
  );
}
