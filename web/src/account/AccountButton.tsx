import './account.css';
import { useState } from 'react';
import { t } from '../i18n';
import { go } from '../ui/router';
import { Avatar } from './Avatar';
import { useMe } from './me';
import { SignInDialog } from './SignInDialog';

export function AccountButton() {
  const { me, loading } = useMe();
  const [open, setOpen] = useState(false);
  // Keeps its place while we ask, so that nothing jumps.
  if (!me && loading) return <span className="link acc-button waiting-me" aria-hidden="true">{t('Sign in')}</span>;

  const user = me?.user;
  const canSignIn = !user && !!me?.google_client_id;
  // One button for both states: focus returns to it after signing in.
  return (
    <>
      <button type="button" className="link acc-button" onClick={() => (canSignIn ? setOpen(true) : go('/me'))}>
        {user && <Avatar name={user.name} picture={user.picture} size={32} />}
        {user ? <span className="acc-button-name">{user.name}<span className="sr-only"> {t('My stats')}</span></span> : canSignIn ? t('Sign in') : t('My stats')}
      </button>
      {open && <SignInDialog onClose={() => setOpen(false)} statsLink />}
    </>
  );
}
