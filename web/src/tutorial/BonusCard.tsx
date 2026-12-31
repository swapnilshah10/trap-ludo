// The one card of the lesson: everything that earns another roll.
import type { ReactNode } from 'react';
import { Emblem } from '../board';
import { t } from '../i18n';
import { RIVAL } from './steps';

const Pic = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">{children}</svg>
);

const Six = () => (
  <Pic>
    <rect x="5" y="7" width="34" height="34" rx="9" fill="var(--paper-edge)" />
    <rect x="5" y="3" width="34" height="34" rx="9" fill="var(--paper)" stroke="var(--paper-edge)" strokeWidth="1.5" />
    {[15, 29].flatMap((x) => [11, 20, 29].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="3.4" fill="var(--seat-0)" />))}
  </Pic>
);
const House = () => (
  <Pic>
    <rect x="9" y="19" width="26" height="21" rx="4" fill="var(--seat-2)" />
    <path d="M6 21L22 7L38 21Z" fill="var(--seat-0)" stroke="var(--seat-0)" strokeWidth="6" strokeLinejoin="round" />
    <path d="M17 40V31A5 5 0 0 1 27 31V40Z" fill="var(--ink)" />
  </Pic>
);
const Pit = () => (
  <Pic>
    <circle cx="22" cy="22" r="19" fill="var(--ink)" stroke="var(--rim)" strokeWidth="1.5" />
    <path d="M6.5 13.5L11.5 21L16.8 14L22 21L27.2 14L32.5 21L37.5 13.5A17 17 0 0 0 6.5 13.5ZM7.5 32L13 25L17.5 31.5L22 25L26.5 31.5L31 25L36.5 32A17 17 0 0 1 7.5 32Z" fill="var(--paper)" />
  </Pic>
);

const REASONS: [ReactNode, string][] = [
  [<Six />, t('You play a 6')],
  [<Emblem seat={RIVAL} size={44} mood="sad" />, t('You knock out a rival')],
  [<House />, t('You bring a token home')],
  [<Pit />, t('You fall in a trap')],
];

export const BonusCard = () => (
  <div className="tut-veil">
    <section className="tut-card" aria-label={t('Bonus rolls')}>
      <h2>{t('Roll again when…')}</h2>
      <ul>{REASONS.map(([art, text]) => <li key={text}>{art}<span>{text}</span></li>)}</ul>
      <p>{t('Never more than 3 rolls in one turn.')}</p>
    </section>
  </div>
);
