import './account.css';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { BackIcon, ThreePitsArt } from '../ui/art/icons';
import { Button, Dialog, IconButton, NameField } from '../ui/controls';
import { go } from '../ui/router';
import { type FailCode, failCode } from './api';
import type { Me, User } from './api-types';
import { SleepyArt } from './art';
import { Avatar } from './Avatar';
import { since } from './format';
import { History } from './History';
import { deleteAccount, loadMe, rename, signOut, useMe } from './me';
import { SignInDialog } from './SignInDialog';
import { Duels, Headline, Rivals, Tricks } from './StatsView';
import { useRecord } from './useRecord';
import { useSlow } from './useSlow';

const TROUBLE: Record<FailCode, string> = {
  unavailable: t('The scorekeeper did not wake up. Try once more.'),
  offline: t('We cannot reach the game server. Check your internet, then try once more.'),
  rate_limited: t('Too many tries. Wait a minute, then try again.'),
  not_signed_in: t('You are signed out. Sign in again first.'),
  bad_request: t('That did not work. Try something else.'),
  bad_token: t('That did not work. Try once more.'),
};

// A line at the top of the page. It takes the focus when the part of the page
// that caused it is gone.
interface News { text: string; focus?: boolean }
type OnNews = (news: News) => void;

export function MePage({ onBack, onPlay }: { onBack: () => void; onPlay: () => void }) {
  const { me, loading } = useMe();
  const [news, setNews] = useState<News>({ text: '' });
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (news.focus) { line.current?.focus(); window.scrollTo(0, 0); } }, [news]);
  return (
    <main className="page">
      <div className="label acc-page">
        <header className="page-head">
          <IconButton label={t('Back')} onClick={onBack}><BackIcon /></IconButton>
          <h1>{t('My stats')}</h1>
        </header>
        <p ref={line} role="status" tabIndex={-1} className="acc-news">{news.text}</p>
        {me ? <Person me={me} onPlay={onPlay} onNews={setNews} />
          : loading ? <Wait />
          : <Trouble onRetry={() => void loadMe()} />}
      </div>
    </main>
  );
}

function Wait() {
  const slow = useSlow(true, 1200);
  return (
    <div className="acc-state" role="status">
      <SleepyArt />
      <p>{slow ? t('Waking the scorekeeper. This takes a few seconds.') : t('Counting your wins…')}</p>
    </div>
  );
}

const Trouble = ({ onRetry }: { onRetry: () => void }) => (
  <div className="acc-state">
    <SleepyArt />
    <p role="alert">{t('We cannot reach the scorekeeper. You can still play.')}</p>
    <Button fill="gold" onClick={onRetry}>{t('Try again')}</Button>
  </div>
);

interface PersonProps { me: Me; onPlay: () => void; onNews: OnNews }

function Person({ me, onPlay, onNews }: PersonProps) {
  const { user } = me;
  return (
    <>
      {user ? <Profile user={user} onNews={onNews} /> : <Guest me={me} onNews={onNews} />}
      {me.saving
        ? <Record key={user ? 'account' : 'guest'} onPlay={onPlay} />
        : (
          <div className="acc-state">
            <SleepyArt />
            <p>{t('Nobody is keeping score right now, so games are not saved. You can still play everything.')}</p>
            <Button fill="gold" onClick={onPlay}>{t('Play a game')}</Button>
          </div>
        )}
      {user ? <AccountActions onNews={onNews} /> : me.saving && (
        <p className="acc-small acc-foot">
          {t('Clearing this site’s data in your browser cuts the link between you and these games.')}
        </p>
      )}
      <button type="button" className="link acc-privacy" onClick={() => go('/privacy')}>{t('What we store')}</button>
    </>
  );
}

function Record({ onPlay }: { onPlay: () => void }) {
  const { state, load, more, loadMore } = useRecord();
  if (state.kind === 'loading') return <Wait />;
  if (state.kind === 'failed') return <Trouble onRetry={load} />;
  const { stats, rivals, games, next } = state;
  if (stats.total.games === 0 && games.length === 0) {
    return (
      <div className="acc-state">
        <ThreePitsArt />
        <h2>{t('A clean sheet')}</h2>
        <p>{t('Finish one game and your wins, traps and tumbles show up here. Pass-and-play games do not count, because everyone shares one screen.')}</p>
        <Button fill="gold" className="big" onClick={onPlay}>{t('Play a game')}</Button>
      </div>
    );
  }
  return (
    <div className="acc-record">
      <Headline stats={stats} />
      <Tricks stats={stats} />
      <Duels stats={stats} />
      <Rivals rivals={rivals} />
      <History games={games} next={next} more={more} onMore={loadMore} />
      <p className="acc-small">{t('Pass-and-play games do not count, because everyone shares one screen.')}</p>
    </div>
  );
}

function Guest({ me, onNews }: { me: Me; onNews: OnNews }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="acc-guest" aria-label={t('Guest')}>
      <p><strong>{t('You play as a guest.')}</strong> {me.saving && t('These stats belong to this browser only.')}</p>
      {me.google_client_id && me.saving && (
        <>
          <p>{t('Sign in to keep them and see them on every device.')}</p>
          <Button fill="gold" onClick={() => setOpen(true)}>{t('Sign in with Google')}</Button>
          {open && <SignInDialog onClose={() => setOpen(false)} onSignedIn={() => onNews({ text: t('Signed in. The games of this browser are yours now.'), focus: true })} />}
        </>
      )}
    </section>
  );
}

function Profile({ user, onNews }: { user: User; onNews: OnNews }) {
  const [editing, setEditing] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) change.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (editing) return <Rename user={user} onNews={onNews} onDone={(saved) => { setEditing(false); if (saved) onNews({ text: t('Name saved.') }); }} />;
  return (
    <section className="acc-profile" aria-label={t('Profile')}>
      <Avatar name={user.name} picture={user.picture} size={64} />
      <p className="acc-who"><strong>{user.name}</strong><span>{t('Playing since {month}', { month: since(user.since) })}</span></p>
      <button ref={change} type="button" className="link" onClick={() => { onNews({ text: '' }); setEditing(true); }}>{t('Change name')}</button>
    </section>
  );
}

function Rename({ user, onNews, onDone }: { user: User; onNews: OnNews; onDone: (saved: boolean) => void }) {
  const [name, setName] = useState(user.name);
  const { busy, error, run } = useAction(onNews);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (!next || busy) return;
    if (next === user.name) onDone(false);
    else run(() => rename(next), () => onDone(true));
  };
  return (
    <form className="acc-rename" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onDone(false); }}>
      <NameField label={t('Your name')} value={name} onChange={setName} autoFocus />
      <p role="alert" className="acc-error">{error}</p>
      <div className="dialog-actions">
        <Button disabled={busy} onClick={() => onDone(false)}>{t('Cancel')}</Button>
        <Button type="submit" fill="gold" disabled={busy || !name.trim()}>{busy ? t('Saving…') : t('Save')}</Button>
      </div>
    </form>
  );
}

function AccountActions({ onNews }: { onNews: OnNews }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction(onNews);
  return (
    <section className="acc-actions" aria-label={t('Account')}>
      <Button disabled={busy} onClick={() => run(signOut, () => onNews({ text: t('You are signed out.'), focus: true }))}>{busy ? t('Signing out…') : t('Sign out')}</Button>
      <button type="button" className="link" onClick={() => setAsking(true)}>{t('Delete my account')}</button>
      <p role="alert" className="acc-error">{error}</p>
      {asking && <DeleteDialog onClose={() => setAsking(false)} onNews={onNews} />}
    </section>
  );
}

// A first try whose answer was lost may have deleted the account, so this must
// not claim that it is still there.
const DELETE_UNSURE = t('You are signed out. If your account still shows after you sign in again, it was not deleted.');

function DeleteDialog({ onClose, onNews }: { onClose: () => void; onNews: OnNews }) {
  const { busy, error, run } = useAction(onNews, DELETE_UNSURE);
  return (
    <Dialog title={t('Delete your account?')} onClose={() => { if (!busy) onClose(); }}>
      <div className="acc-delete">
        <p><strong>{t('Deleted for good:')}</strong></p>
        <ul>
          <li>{t('your name, picture, email and Google account id')}</li>
          <li>{t('your stats, rivals, daily results and list of games')}</li>
          <li>{t('your sign-in on every device')}</li>
        </ul>
        <p><strong>{t('Not deleted:')}</strong> {t('finished games and their moves. Your name in them becomes “Player”, and nothing links them to you any more.')}</p>
        <p>{t('We cannot undo this.')}</p>
      </div>
      <p role="alert" className="acc-error">{error}</p>
      <div className="dialog-actions">
        <Button autoFocus disabled={busy} onClick={onClose}>{t('Keep it')}</Button>
        <Button fill="red" disabled={busy} onClick={() => run(deleteAccount, () => onNews({ text: t('Your account is deleted.'), focus: true }))}>{busy ? t('Deleting…') : t('Delete')}</Button>
      </div>
    </Dialog>
  );
}

// One request at a time, with its error in plain words.
function useAction(onNews: OnNews, signedOut = TROUBLE.not_signed_in): { busy: boolean; error: string; run: (work: () => Promise<void>, then: () => void) => void } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (work: () => Promise<void>, then: () => void) => {
    setBusy(true);
    setError('');
    work().then(then, (e: unknown) => {
      const code = failCode(e);
      setError(TROUBLE[code]);
      if (code !== 'not_signed_in') return;
      // The account ended elsewhere, and this part of the page goes away with it.
      onNews({ text: signedOut, focus: true });
      void loadMe();
    }).finally(() => setBusy(false));
  };
  return { busy, error, run };
}
