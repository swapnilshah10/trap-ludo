// A calm offer to put the game on the home screen, only after a finished game.
import { useEffect, useState } from 'react';
import { track } from '../account';
import { t } from '../i18n';
import { installKept } from '../net/storage';
import { HomeArt, ShareIosIcon } from '../ui/art/icons';
import { Button, Dialog } from '../ui/controls';
import { askInstall, useInstall } from './install';

/** What the button does depends on the browser. Nothing where it is impossible. */
export function InstallButton({ onDone }: { onDone?: () => void }) {
  const way = useInstall((s) => s.way);
  const [explain, setExplain] = useState(false);
  const close = () => { setExplain(false); onDone?.(); };
  if (!way) return null;
  return (
    <>
      <Button onClick={() => { if (way === 'ios') setExplain(true); else void askInstall().then(onDone); }}>{t('Install')}</Button>
      {explain && (
        <Dialog title={t('Add to your home screen')} onClose={close}>
          <ol className="steps">
            <li><span>{t('Tap the Share button of your browser.')}</span><ShareIosIcon size={28} /></li>
            <li><span>{t('Scroll down and choose “Add to Home Screen”.')}</span></li>
            <li><span>{t('Tap “Add”. Trap Ludo then opens like any other app.')}</span></li>
          </ol>
          <Button fill="gold" onClick={close}>{t('Got it')}</Button>
        </Dialog>
      )}
    </>
  );
}

/** Whether this results screen shows the hint. Decided once per game. */
export function useInstallHint(): boolean {
  const way = useInstall((s) => s.way);
  const [due] = useState(installKept.due);
  const [start] = useState(way);
  const show = due && start !== null;
  useEffect(() => {
    if (!show) return;
    installKept.shown();
    track('install_shown');
  }, [show]);
  return show;
}

export function InstallHint() {
  const way = useInstall((s) => s.way);
  const [closed, setClosed] = useState(false);
  if (closed || !way) return null;
  return (
    <section className="install" aria-label={t('Install')}>
      <HomeArt />
      <p><strong>{t('Keep Trap Ludo on this device')}</strong> <span>{t('It opens at once and works offline.')}</span></p>
      <div>
        <InstallButton onDone={() => setClosed(true)} />
        <button type="button" className="link" onClick={() => { installKept.stop(); setClosed(true); }}>{t('No thanks')}</button>
      </div>
    </section>
  );
}
