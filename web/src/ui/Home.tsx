import { useState, type ReactNode } from 'react';
import { AccountButton, useDailyTeaser } from '../account';
import { ITCH, OFFLINE, PORTAL, openFull } from '../itch';
import { Emblem } from '../board';
import { t } from '../i18n';
import { reloadFresh, useUpdate } from '../pwa/updates';
import { HomeMore } from '../seo/More';
import { tutorialSeen } from '../tutorial';
import { Hero, Wordmark } from './art/Hero';
import { BotArt, DailyArt, Flame, FriendsArt, PassArt, SettingsIcon } from './art/icons';
import { Button, IconButton, NameField } from './controls';
import { RoomCode } from './RoomCode';
import { go, type NewMode } from './router';
import { useMyName } from './useMyName';

const MODES: { mode: NewMode; art: ReactNode; title: string; text: string }[] = [
  { mode: 'friends', art: <FriendsArt />, title: t('Play with friends'), text: t('Send a link, 2 to 4 players') },
  { mode: 'local', art: <PassArt />, title: t('Pass and play'), text: t('One phone for everyone') },
  { mode: 'bot', art: <BotArt />, title: t('Play a bot'), text: t('It sets traps too') },
];
// Friends meet on our server, which a portal build does not use.
const SHOWN = PORTAL ? MODES.filter((m) => m.mode !== 'friends') : MODES;
// On itch.io what needs the server opens the full game.
const open = (path: string) => (ITCH ? openFull(path) : go(path));

function DailyEntry() {
  const { played, streak } = useDailyTeaser();
  const text = played !== null ? t('Done today, in {n} rolls', { n: played })
    : streak > 0 ? t('Play today to keep your streak')
    : t('The same puzzle for everyone');
  return (
    <Button className="mode daily" onClick={() => open('/daily')}>
      <DailyArt />
      <span><strong>{t('Daily board')}</strong><small>{text}</small></span>
      {streak > 0 && (
        <span className="streak">
          <Flame /><b aria-hidden="true">{streak}</b>
          <span className="sr-only">{streak === 1 ? t('Streak: 1 day') : t('Streak: {n} days', { n: streak })}</span>
        </span>
      )}
    </Button>
  );
}

export function Home({ onLearn, onSettings }: { onLearn: () => void; onSettings: () => void }) {
  const isNew = !tutorialSeen();
  const [name, setName] = useMyName();
  const [joining, setJoining] = useState(false);
  const update = useUpdate((s) => s.waiting !== null);
  return (
    <main className={OFFLINE ? 'page' : 'page with-more'}>
      <div className="label home">
        <div className="home-top">
          <button type="button" className="link" onClick={() => go('/how-to-play')}>{t('How to play')}</button>
          {!OFFLINE && <AccountButton />}
          <IconButton label={t('Settings')} onClick={onSettings}><SettingsIcon /></IconButton>
        </div>
        <div className="home-art">
          <Wordmark />
          <Hero />
          <p className="pitch">{t('Ludo with snakes and ladders you can see, and traps you can’t')}</p>
        </div>
        <div className="home-play">
          <NameField label={t('Your name')} value={name} placeholder={t('Type a name')} onChange={setName} />
          {isNew && (
            <Button fill="gold" className="mode learn" onClick={onLearn}>
              <Emblem seat={0} size={46} />
              <span><strong>{t('Learn in 1 minute')}</strong><small>{t('First time here? Start with this')}</small></span>
            </Button>
          )}
          <nav className={isNew ? 'modes tiles' : 'modes'} aria-label={t('Choose a game')}>
            {SHOWN.map((m, i) => (
              <Button key={m.mode} fill={!isNew && i === 0 ? 'gold' : 'paper'} className={`mode ${m.mode}`} onClick={() => (m.mode === 'friends' ? open('/new/friends') : go(`/new/${m.mode}`))}>
                {m.art}
                <span><strong>{m.title}</strong><small>{m.text}</small></span>
              </Button>
            ))}
            {/* A newcomer has enough to choose from. */}
            {!isNew && !PORTAL && <DailyEntry />}
          </nav>
          {!PORTAL && (
            <div className="home-foot">
              <button type="button" className="link small" onClick={() => (ITCH ? openFull('/') : setJoining(true))}>{t('Have a room code?')}</button>
              {/* Newcomers have no daily button above. */}
              {isNew && <button type="button" className="link small" onClick={() => open('/daily')}>{t('Today’s puzzle')}</button>}
              {update
                ? <button type="button" className="link small" onClick={() => void reloadFresh()}>{t('Get the new version')}</button>
                : <button type="button" className="link small" onClick={() => open('/privacy')}>{t('Privacy')}</button>}
            </div>
          )}
        </div>
      </div>
      {!OFFLINE && <HomeMore />}
      {joining && <RoomCode name={name} onClose={() => setJoining(false)} />}
    </main>
  );
}
