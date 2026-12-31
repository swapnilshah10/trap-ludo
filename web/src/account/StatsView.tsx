import type { ReactNode } from 'react';
import { Emblem } from '../board';
import { ThreePitsArt } from '../ui/art/icons';
import { GUIDE_ART } from '../ui/art/guide';
import { GOLD, RED, TEAL } from '../ui/art/ink';
import type { Level, Stats } from './api-types';
import { BotFace, ClockArt, KnockedArt, LadderArt, Match, MedalArt, PeopleFace, PitArt, SnakeArt } from './art';
import { cheek, count, duelStamp, duelText, duration, exactDuration } from './format';

const MATCHES = 10;

export function Headline({ stats }: { stats: Stats }) {
  const { total, current_streak: now, best_streak: best } = stats;
  const sticks = Math.min(MATCHES, Math.max(best, 5));
  return (
    <section className="acc-headline" aria-label="Wins and streaks">
      <p className="acc-wins"><b>{total.wins}</b> <span>{total.wins === 1 ? 'win' : 'wins'} in {count(total.games, 'game')}</span></p>
      <div className="acc-streak">
        <div className="acc-matches" aria-hidden="true">
          {Array.from({ length: sticks }, (_, i) => <Match key={i} lit={i < now} />)}
        </div>
        <p>{now > 0 ? `${count(now, 'win')} in a row` : 'No streak right now'}<br />Best streak: {best}</p>
      </div>
      <p className="acc-cheek">{cheek(stats)}</p>
    </section>
  );
}

export function Tricks({ stats: s }: { stats: Stats }) {
  const tiles: [art: ReactNode, n: number, one: string, many: string][] = [
    [<PitArt victim={RED} flag={GOLD} />, s.times_trapped, 'time trapped', 'times trapped'],
    [<ThreePitsArt />, s.bluffs_called, 'fake stepped on', 'fakes stepped on'],
    [GUIDE_ART.knock, s.captures, 'token knocked out', 'tokens knocked out'],
    [<KnockedArt />, s.times_captured, 'time knocked out', 'times knocked out'],
    [<SnakeArt />, s.snakes, 'snake slid down', 'snakes slid down'],
    [<LadderArt />, s.ladders, 'ladder climbed', 'ladders climbed'],
  ];
  return (
    <section aria-labelledby="acc-tricks">
      <h2 id="acc-tricks">Tricks and tumbles</h2>
      <ul className="acc-tricks">
        <li className="acc-hero">
          <div className="acc-pit"><PitArt victim={TEAL} /><Emblem seat={0} size={52} mood="laugh" /></div>
          <p><b>{s.traps_landed}</b> {s.traps_landed === 1 ? 'player fell into your trap' : 'players fell into your traps'}</p>
        </li>
        {tiles.map(([art, n, one, many]) => <li key={many}>{art}<p><b>{n}</b> {n === 1 ? one : many}</p></li>)}
        <li><ClockArt /><p><b className="acc-time">{duration(s.play_seconds)}</b> at the board</p></li>
        <li><MedalArt /><p><b className="acc-time">{s.fastest_win_seconds === null ? 'Not yet' : exactDuration(s.fastest_win_seconds)}</b> fastest win</p></li>
      </ul>
    </section>
  );
}

const LEVELS: [Level, string][] = [['easy', 'Easy bot'], ['medium', 'Medium bot'], ['hard', 'Hard bot']];

export function Duels({ stats }: { stats: Stats }) {
  const rows = [
    { name: 'People', art: <PeopleFace />, tally: stats.vs_people },
    ...LEVELS.map(([level, name]) => ({ name, art: <BotFace level={level} />, tally: stats.vs_bots[level] })),
  ];
  return (
    <section aria-labelledby="acc-duels">
      <h2 id="acc-duels">You against</h2>
      <ul className="acc-duels">
        {rows.map(({ name, art, tally }) => {
          const stamp = duelStamp(tally);
          return (
            <li key={name}>
              {art}
              <span className="seat-name">{name}<small>{duelText(tally)}</small></span>
              {stamp && <span className={`acc-stamp ${stamp === 'You lead' ? 'lead' : ''}`}>{stamp}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
