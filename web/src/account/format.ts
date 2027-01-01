import { language, t } from '../i18n';
import type { HistoryGame, HistoryPlayer, Level, Stats, Tally } from './api-types';

const LOCALE = `${language()}-IN-u-nu-latn`; // the same digits as in the rest of the game

const names = new Intl.ListFormat(LOCALE, { type: 'conjunction' });
export const list = (all: string[]): string => names.format(all);

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return t('{s} s', { s });
  const min = Math.floor(s / 60);
  if (min < 60) return t('{min} min', { min });
  const h = Math.floor(min / 60);
  return min % 60 && h < 100 ? t('{h} h {min} min', { h, min: min % 60 }) : t('{h} h', { h });
}
export function exactDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s >= 60 && s < 3600 && s % 60 ? t('{min} min {s} s', { min: Math.floor(s / 60), s: s % 60 }) : duration(s);
}

const time = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' });
const dayYear = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const month = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });

export const since = (iso: string): string => month.format(new Date(iso));
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return t('Today, {time}', { time: time.format(d) });
  if (d.toDateString() === yesterday.toDateString()) return t('Yesterday, {time}', { time: time.format(d) });
  return d.getFullYear() === now.getFullYear() ? day.format(d) : dayYear.format(d);
}

export function outcome(g: HistoryGame): string {
  const you = g.players.find((p) => p.you);
  if (!g.finished) return t('Not finished');
  if (g.won) return t('You won');
  return you?.place && g.players.length > 2 ? t('Place {place} of {n}', { place: you.place, n: g.players.length }) : t('You lost');
}

const oneBot = (level: Level, name: string): string =>
  ({ easy: t('{name} (easy bot)', { name }), medium: t('{name} (medium bot)', { name }), hard: t('{name} (hard bot)', { name }) })[level];
const allBots = (level: Level, of: string): string =>
  ({ easy: t('{names} (easy bots)', { names: of }), medium: t('{names} (medium bots)', { names: of }), hard: t('{names} (hard bots)', { names: of }) })[level];
const opponent = (p: HistoryPlayer) => (p.bot ? oneBot(p.bot, p.name) : p.name);
export function opponents(g: HistoryGame): string {
  const others = g.players.filter((p) => !p.you);
  const level = others[0]?.bot;
  if (level && others.length > 1 && others.every((p) => p.bot === level)) return allBots(level, list(others.map((p) => p.name)));
  return list(others.map(opponent));
}

/** The small print of a game in the list. */
export function facts(g: HistoryGame): string {
  return [
    duration(g.seconds),
    g.traps_landed > 0 && (g.traps_landed === 1 ? t('1 trap landed') : t('{n} traps landed', { n: g.traps_landed })),
    g.times_trapped > 0 && (g.times_trapped === 1 ? t('trapped once') : t('trapped {n} times', { n: g.times_trapped })),
    g.captures > 0 && (g.captures === 1 ? t('1 token knocked out') : t('{n} tokens knocked out', { n: g.captures })),
  ].filter(Boolean).join(', ');
}

export function duelText({ games, wins }: Tally): string {
  if (games === 0) return t('Not played yet');
  if (games === 1) return wins === 1 ? t('Won the only game') : t('Lost the only game');
  return t('Won {wins} of {games} games', { wins, games });
}

export type Stamp = 'lead' | 'even' | 'trail';
export const stampFor = (wins: number, losses: number): Stamp => (wins > losses ? 'lead' : wins === losses ? 'even' : 'trail');
export const stampText = (stamp: Stamp): string => ({ lead: t('You lead'), even: t('Even'), trail: t('You trail') })[stamp];

export function cheek(s: Stats): string {
  if (s.total.games === 0) return t('Nothing counted yet. The board is waiting.');
  if (s.total.wins === 0) return t('No win yet. The die owes you one.');
  if (s.current_streak >= 3) return t('You are on a roll. The others are getting nervous.');
  if (s.traps_landed > s.times_trapped) return t('Nobody is safe from your traps.');
  if (s.times_trapped > s.traps_landed) return t('You do like finding traps with your feet.');
  return t('Neat and tidy. Suspiciously tidy.');
}
