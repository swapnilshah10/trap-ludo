import './account.css';
import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { MedalArt } from './art';
import { Button } from '../ui/controls';
import { useMe } from './me';
import { SignInDialog } from './SignInDialog';

const KEY = 'trapludo.signin-asked';
const today = () => new Date().toDateString();
function askedToday(): boolean {
  try { return localStorage.getItem(KEY) === today(); } catch { return true; } // cannot remember, so do not nag
}

export function SignInPrompt() {
  const { me } = useMe();
  const [state, setState] = useState<'ask' | 'open' | 'done' | 'gone'>(() => (askedToday() ? 'gone' : 'ask'));
  const possible = !!me && me.saving && !!me.google_client_id;
  const visible = state === 'done' || (state !== 'gone' && possible && !me.user);
  useEffect(() => {
    if (!visible) return;
    try { localStorage.setItem(KEY, today()); } catch { /* storage is blocked */ }
  }, [visible]);

  if (!visible) return null;
  if (state === 'done') return <p className="acc-prompt-done" role="status">{t('Signed in. Your stats are safe.')}</p>;
  return (
    <aside className="acc-prompt" aria-label={t('Sign in')}>
      <MedalArt />
      <p><strong>{t('Keep your stats on every device')}</strong></p>
      <div>
        <Button onClick={() => setState('open')}>{t('Sign in')}</Button>
        <button type="button" className="link" onClick={() => setState('gone')}>{t('Not now')}</button>
      </div>
      {state === 'open' && <SignInDialog onClose={() => setState('ask')} onSignedIn={() => setState('done')} />}
    </aside>
  );
}
