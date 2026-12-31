import { type ReactNode, useState } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import { ThreePitsArt } from '../ui/art/icons';
import { GUIDE_ART } from '../ui/art/guide';
import { GOLD } from '../ui/art/ink';
import { Button } from '../ui/controls';
import type { Level, Rival, Stats } from './api-types';
import { BotFace, ClockArt, DodgeArt, KnockedArt, LadderArt, MedalArt, PeopleFace, PitArt, SnakeArt, StreakFlag } from './art';
import { Avatar } from './Avatar';
import { cheek, duelText, duration, exactDuration, type Stamp, stampFor, stampText } from './format';

const FLAGS = 10;

export function Headline({ stats }: { stats: Stats }) {
  const { total, current_streak: now, best_streak: best } = stats;
  const flags = Math.min(FLAGS, Math.max(best, 5));
  return (
    <section className="acc-headline" aria-label={t('Wins and streaks')}>
      <p className="acc-wins"><b>{total.wins}</b> <span>{total.wins === 1 ? t('win') : t('wins')}</span></p>
      <p>{total.games === 1 ? t('1 game played') : t('{n} games played', { n: total.games })}</p>
      <div className="acc-streak">
        <div className="acc-flags" aria-hidden="true">
          {Array.from({ length: flags }, (_, i) => <StreakFlag key={i} up={i < now} />)}
        </div>
        <p>
          {now === 0 ? t('No streak right now') : now === 1 ? t('1 win in a row') : t('{n} wins in a row', { n: now })}
          <br />{t('Best streak: {n}', { n: best })}
        </p>
      </div>
      <p className="acc-cheek">{cheek(stats)}</p>
    </section>
  );
}

export function Tricks({ stats: s }: { stats: Stats }) {
  const tiles: [art: ReactNode, n: number, label: string][] = [
    [<PitArt victim={0} flag={GOLD} />, s.times_trapped, s.times_trapped === 1 ? t('time trapped') : t('times trapped')],
    [<ThreePitsArt />, s.bluffs_called, s.bluffs_called === 1 ? t('fake stepped on') : t('fakes stepped on')],
    [GUIDE_ART.knock, s.captures, s.captures === 1 ? t('token knocked out') : t('tokens knocked out')],
    [<KnockedArt />, s.times_captured, s.times_captured === 1 ? t('time knocked out') : t('times knocked out')],
    [<SnakeArt />, s.snakes, s.snakes === 1 ? t('snake slid down') : t('snakes slid down')],
    [<LadderArt />, s.ladders, s.ladders === 1 ? t('ladder climbed') : t('ladders climbed')],
  ];
  return (
    <section aria-labelledby="acc-tricks">
      <h2 id="acc-tricks">{t('Tricks and tumbles')}</h2>
      <ul className="acc-tricks">
        <li className="acc-hero">
          <div className="acc-pit"><PitArt victim={1} /><Emblem seat={0} size={52} mood="laugh" /></div>
          <p><b>{s.traps_landed}</b> {s.traps_landed === 1 ? t('player fell into your trap') : t('players fell into your traps')}</p>
        </li>
        <li className="acc-wide">
          <DodgeArt />
          <p><b>{s.fakes_believed}</b> {s.fakes_believed === 1 ? t('time a rival steered clear of your fake') : t('times a rival steered clear of your fakes')}</p>
        </li>
        {tiles.map(([art, n, label], i) => <li key={i}>{art}<p><b>{n}</b> {label}</p></li>)}
        <li><ClockArt /><p><b className="acc-time">{duration(s.play_seconds)}</b> {t('at the board')}</p></li>
        <li><MedalArt /><p><b className="acc-time">{s.fastest_win_seconds === null ? t('Not yet') : exactDuration(s.fastest_win_seconds)}</b> {t('fastest win')}</p></li>
      </ul>
    </section>
  );
}

const StampTag = ({ stamp }: { stamp: Stamp }) => <span className={`acc-stamp ${stamp}`}>{stampText(stamp)}</span>;

const LEVELS: [Level, string][] = [['easy', t('Easy bot')], ['medium', t('Medium bot')], ['hard', t('Hard bot')]];

export function Duels({ stats }: { stats: Stats }) {
  const rows = [
    { name: t('People'), art: <PeopleFace />, tally: stats.vs_people },
    ...LEVELS.map(([level, name]) => ({ name, art: <BotFace level={level} />, tally: stats.vs_bots[level] })),
  ];
  return (
    <section aria-labelledby="acc-duels">
      <h2 id="acc-duels">{t('You against')}</h2>
      <ul className="acc-duels">
        {rows.map(({ name, art, tally }) => (
          <li key={name}>
            {art}
            <span className="seat-name">{name}<small>{duelText(tally)}</small></span>
            {tally.games > 0 && <StampTag stamp={stampFor(tally.wins, tally.games - tally.wins)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

const FIRST_RIVALS = 5;

export function Rivals({ rivals }: { rivals: Rival[] }) {
  const [all, setAll] = useState(false);
  if (rivals.length === 0) return null;
  return (
    <section aria-labelledby="acc-rivals">
      <h2 id="acc-rivals">{t('Your rivals')}</h2>
      <p className="acc-small">{t('People you met in online games. With 3 or 4 players, somebody else can win too.')}</p>
      <ul className="acc-duels acc-rivals">
        {(all ? rivals : rivals.slice(0, FIRST_RIVALS)).map((r, i) => (
          <li key={i}>
            <Avatar name={r.name} picture={null} size={44} />
            <span className="seat-name">
              <span className="acc-rival"><span>{r.name}</span><StampTag stamp={stampFor(r.wins, r.losses)} /></span>
              <small>{r.games === 1 ? t('1 game: you won {wins}, they won {losses}', { wins: r.wins, losses: r.losses }) : t('{n} games: you won {wins}, they won {losses}', { n: r.games, wins: r.wins, losses: r.losses })}</small>
              {r.trapped_them + r.trapped_me > 0 && <small>{t('Traps: yours caught {a}, theirs caught {b}', { a: r.trapped_them, b: r.trapped_me })}</small>}
            </span>
          </li>
        ))}
      </ul>
      {!all && rivals.length > FIRST_RIVALS && <Button className="wide" onClick={() => setAll(true)}>{t('Show all {n} rivals', { n: rivals.length })}</Button>}
    </section>
  );
}
