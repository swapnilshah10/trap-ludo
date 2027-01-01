import './account.css';
import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { DailyMore } from '../seo/More';
import { DailyShareButton } from '../share';
import { BackIcon } from '../ui/art/icons';
import { Button, IconButton } from '../ui/controls';
import type { Daily } from './api-types';
import { MiloArt, SleepyArt, StreakStar } from './art';
import { boardEnds, boardNumber, dailyAt, finishDaily, useDaily } from './daily';
import { duration } from './format';
import { useMe } from './me';
import { SignInDialog } from './SignInDialog';
import { track } from './track';
import { useSlow } from './useSlow';

interface Run { number: number; rolls: number }
interface Props { onBack: () => void; onPlay: () => void; finished?: Run | null }

let counted: number | null = null; // the board whose end was already reported

export function DailyPage({ onBack, onPlay, finished = null }: Props) {
  // Before the first request, so that its answer has the last word.
  useEffect(() => {
    if (!finished) return;
    finishDaily(finished);
    if (counted === finished.number) return;
    counted = finished.number;
    track('daily_finish', String(finished.rolls));
  }, [finished]);
  const { kept, fresh, state, load } = useDaily();
  const { me } = useMe();
  const now = useNow();

  const number = fresh && kept ? kept.number : Math.max(boardNumber(now), finished?.number ?? 1);
  const ends = fresh && kept ? Date.parse(kept.resets_at) : boardEnds(number);
  const over = now >= ends;
  useEffect(() => { if (over && fresh) load(); }, [over, fresh, load]);

  const { played, streak } = dailyAt(kept, number);
  const today = finished?.number === number ? finished : null;
  const rolls = played ?? today?.rolls ?? null;
  const saved = !(fresh && played === null) && me?.saving !== false;
  const offline = state === 'offline';

  return (
    <main className="page with-more">
      <div className="label acc-page acc-daily">
        <header className="page-head">
          <IconButton label={t('Back')} onClick={onBack}><BackIcon /></IconButton>
          <h1>{t('Daily board')}</h1>
        </header>

        <section className="acc-today" aria-label={t('Today')}>
          <p className="acc-board">{t('Board {number}', { number })}</p>
          {rolls !== null ? (
            <>
              <p className="acc-rolls"><b>{rolls}</b> {rolls === 1 ? t('roll') : t('rolls')}</p>
              <div className="acc-compare" role="status">
                {!saved ? <p>{t('This run was not saved, because nobody is keeping score right now.')}</p>
                  : fresh && kept ? <p>{comparison(kept)}</p>
                  : state === 'loading' ? <Asking />
                  : <><p>{offline ? t('You are offline, so we cannot compare your run yet.') : t('The comparison did not arrive.')}</p><button type="button" className="link" onClick={load}>{t('Try again')}</button></>}
                {today && played !== null && played !== today.rolls && (
                  <p>{t('Your first run counts. This one took {n} rolls.', { n: today.rolls })}</p>
                )}
              </div>
              <DailyShareButton fill="gold" className="wide big" run={{ number, rolls, streak: saved ? Math.max(1, streak) : 1, better_than: fresh && kept ? kept.better_than : null }} />
            </>
          ) : offline ? (
            <>
              <SleepyArt />
              <p role="status">{t('The daily board needs a connection. Everybody plays the same one, so it comes from our server.')}</p>
              <Button fill="gold" className="wide big" onClick={load}>{t('Try again')}</Button>
            </>
          ) : (
            <>
              <MiloArt />
              {finished && finished.number < number && (
                <p role="status">{t('You finished board {number} in {n} rolls. The next one is out already.', { number: finished.number, n: finished.rolls })}</p>
              )}
              <p>{t('Milo hid 2 traps. Get both tokens home in as few rolls as you can.')}</p>
              <Button fill="gold" className="wide big" onClick={onPlay}>{t('Play today’s board')}</Button>
              <p className="acc-small">{t('Everybody gets the same rolls. Your first finished run counts.')}</p>
              {me?.saving === false && <p className="acc-small">{t('Nobody is keeping score right now, so your result will not be saved.')}</p>}
            </>
          )}
          <p className="acc-next">{over ? t('The next board is ready') : t('Next board in {time}', { time: left(ends - now) })}</p>
        </section>

        <Streak kept={kept} number={number} streak={streak} played={played !== null} waiting={state === 'loading'} failed={!fresh && state !== 'loading'} />
        {me && !me.user && me.saving && me.google_client_id && <KeepStreak onSignedIn={load} />}
      </div>
      <DailyMore />
    </main>
  );
}

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 10_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}
const left = (ms: number): string => duration(Math.max(1, Math.ceil(ms / 60_000)) * 60);

function Asking() {
  const slow = useSlow(true, 1500);
  return <p>{slow ? t('Waking the scorekeeper. This takes a few seconds.') : t('Asking how the others did…')}</p>;
}

export function comparison({ players, better_than: better }: Pick<Daily, 'players' | 'better_than'>): string {
  if (players <= 1) return t('You are the first one to finish today. Now the others have to beat you.');
  if (better === null) return t('{n} players have finished so far. Come back later to see how you did.', { n: players });
  if (better >= 100) return t('Nobody did better today. Enjoy it while it lasts.');
  if (better > 0) return t('Better than {n}% of today’s players', { n: better });
  return t('A tough one. Nobody has needed more rolls yet.');
}

interface StreakProps { kept: Daily | null; number: number; streak: number; played: boolean; waiting: boolean; failed: boolean }

function Streak({ kept, number, streak, played, waiting, failed }: StreakProps) {
  const recent = [...(kept?.recent ?? [])];
  // An answer from yesterday knows nothing about today.
  for (let n = (recent.at(-1)?.number ?? number - 1) + 1; n <= number; n++) recent.push({ number: n, rolls: null });
  const boards = recent.slice(-7);
  return (
    <section aria-labelledby="acc-streak" aria-busy={waiting}>
      <h2 id="acc-streak">{streak === 0 ? t('No streak yet') : streak === 1 ? t('Streak: 1 day') : t('Streak: {n} days', { n: streak })}</h2>
      <p>{played ? t('Come back tomorrow to keep it going.') : streak > 0 ? t('Play today to keep your streak') : t('Finish a board every day to build one.')}</p>
      {kept && kept.best_streak > Math.max(1, streak) && <p className="acc-small">{t('Your best streak: {n} days', { n: kept.best_streak })}</p>}
      <ol className="acc-week" aria-label={t('Your last boards')}>
        {boards.map((b) => (
          <li key={b.number} className={b.number === number ? 'today' : ''} aria-current={b.number === number ? 'date' : undefined}>
            <StreakStar up={b.rolls !== null} />
            <b aria-hidden="true">{b.rolls ?? '–'}</b>
            <small aria-hidden="true">{b.number === number ? t('Today') : t('No. {number}', { number: b.number })}</small>
            <span className="sr-only">
              {b.rolls === null ? t('Board {number}: not finished', { number: b.number })
                : b.rolls === 1 ? t('Board {number}: 1 roll', { number: b.number })
                : t('Board {number}: {n} rolls', { number: b.number, n: b.rolls })}
            </span>
          </li>
        ))}
      </ol>
      {failed && kept && <p className="acc-small">{t('These numbers are from your last visit. We could not get new ones.')}</p>}
    </section>
  );
}

function KeepStreak({ onSignedIn }: { onSignedIn: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <aside className="acc-guest" aria-label={t('Sign in')}>
      <p>{t('Your streak lives in this browser. Sign in to keep it on every device.')}</p>
      <Button onClick={() => setOpen(true)}>{t('Sign in')}</Button>
      {open && <SignInDialog onClose={() => setOpen(false)} onSignedIn={onSignedIn} />}
    </aside>
  );
}
