import './account.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { Button, Dialog } from '../ui/controls';
import { go } from '../ui/router';
import { type FailCode, failCode } from './api';
import { SleepyArt } from './art';
import { showGoogleButton } from './google';
import { signIn, useMe } from './me';
import { track } from './track';
import { useSlow } from './useSlow';

type Phase = 'loading' | 'blocked' | 'ready' | 'sending';

const REFUSED: Partial<Record<FailCode, string>> = {
  rate_limited: t('Too many tries. Wait a minute, then try again.'),
  unavailable: t('The scorekeeper did not wake up. Try once more.'),
  offline: t('We cannot reach the game server. Check your internet, then try once more.'),
};

interface Props { onClose: () => void; onSignedIn?: () => void; statsLink?: boolean }

export function SignInDialog({ onClose, onSignedIn, statsLink }: Props) {
  const clientId = useMe().me?.google_client_id ?? null;
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [popup, setPopup] = useState(false); // the Google window was opened
  const [kept, setKept] = useState<string | null>(null); // an answer from Google that we could not deliver
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => track('sign_in_tap'), []);

  // Signing in can remove this dialog's parent before the answer is handled, so
  // the callbacks run even when it is gone.
  const done = useRef(() => undefined as void);
  done.current = () => { onClose(); onSignedIn?.(); };

  const send = useCallback(async (credential: string) => {
    setPopup(false);
    setError(null);
    setKept(null);
    setPhase('sending');
    try {
      await signIn(credential);
      done.current();
    } catch (e) {
      const code = failCode(e);
      setPhase('ready');
      setError(REFUSED[code] ?? t('Google’s answer did not check out. Press the button once more.'));
      if (REFUSED[code]) setKept(credential);
    }
  }, []);

  const draw = useCallback(() => {
    if (!clientId || !box.current) return;
    setPhase('loading');
    showGoogleButton(clientId, box.current, { onCredential: send, onClick: () => { setError(null); setPopup(true); } })
      .then(() => setPhase('ready'), () => setPhase('blocked'));
  }, [clientId, send]);
  useEffect(draw, [draw]);

  const closed = usePopupClosed(popup);
  const waking = useSlow(phase === 'sending', 1500);

  return (
    <Dialog title={t('Sign in')} onClose={onClose} className="acc-signin">
      <p>{t('Keep your stats and games on every device. You can play everything without an account too.')}</p>
      <div className="acc-google" aria-busy={phase === 'loading' || phase === 'sending'}>
        <div ref={box} className="acc-google-box" hidden={phase === 'blocked' || phase === 'sending' || kept !== null} />
        {phase === 'loading' && <p className="acc-google-note" role="status">{t('Asking Google for its button…')}</p>}
        {phase === 'sending' && (
          <div className="acc-wait" role="status">
            <SleepyArt />
            <p>{waking ? t('Waking the scorekeeper. This takes a few seconds.') : t('Signing you in…')}</p>
          </div>
        )}
        {phase === 'blocked' && (
          <>
            <p role="alert">{t('Google’s button did not load. An ad blocker or your network may be stopping it.')}</p>
            <Button fill="gold" onClick={draw}>{t('Try again')}</Button>
          </>
        )}
        {error && phase === 'ready' && <p role="alert" className="acc-error">{error}</p>}
        {kept && phase === 'ready' && <Button fill="gold" onClick={() => void send(kept)}>{t('Try again')}</Button>}
        {closed && phase === 'ready' && !error && (
          <p role="status">{t('Did the Google window close, or never open? Press the button to try again. Your browser must allow pop-ups here.')}</p>
        )}
      </div>
      <p className="acc-small">
        {t('Google gives us your name, picture and email. We never show your email to anyone.')}
      </p>
      <div className="acc-links">
        {statsLink && <button type="button" className="link" onClick={() => { onClose(); go('/me'); }}>{t('My stats without signing in')}</button>}
        <button type="button" className="link" onClick={() => { onClose(); go('/privacy'); }}>{t('Privacy')}</button>
      </div>
    </Dialog>
  );
}

// Google does not tell us when its window is closed. This page has the focus
// again then, and no answer has come.
function usePopupClosed(open: boolean): boolean {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    setClosed(false);
    if (!open) return;
    let here = 0;
    const timer = setInterval(() => {
      here = document.hasFocus() && !document.hidden ? here + 1 : 0;
      if (here >= 5) setClosed(true);
    }, 500);
    return () => clearInterval(timer);
  }, [open]);
  return closed;
}
