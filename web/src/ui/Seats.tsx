// The list of seats in the setup and the lobby, in two groups when teams play.
import { Fragment, type ReactNode } from 'react';
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { TeamHead, teamOrder } from './Options';

interface SeatsProps { seats: Seat[]; teams: boolean; you: Seat | null; label: string; children: (seat: Seat) => ReactNode }

export function Seats({ seats, teams, you, label, children }: SeatsProps) {
  if (!teams) return <ul className="seats" aria-label={label}>{seats.map((s) => <Fragment key={s}>{children(s)}</Fragment>)}</ul>;
  const [a, b, c, d] = teamOrder(you) as [Seat, Seat, Seat, Seat];
  const groups: { pair: [Seat, Seat]; title: string }[] = [
    { pair: [a, b], title: you === null ? t('Team 1') : t('Your team') },
    { pair: [c, d], title: you === null ? t('Team 2') : t('Rivals') },
  ];
  return (
    <div className="seats teams">
      {groups.map(({ pair, title }) => (
        <section key={pair[0]}>
          <TeamHead seats={pair} title={title} />
          <ul aria-label={title}>{pair.map((s) => <Fragment key={s}>{children(s)}</Fragment>)}</ul>
        </section>
      ))}
    </div>
  );
}
