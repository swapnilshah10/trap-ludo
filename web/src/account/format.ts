import type { HistoryGame, HistoryPlayer, Stats, Tally } from './api-types';

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 && h < 100 ? `${h} h ${min % 60} min` : `${h} h`;
}
export function exactDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s >= 60 && s < 3600 && s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : duration(s);
}

const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dayYear = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const month = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });

export const since = (iso: string): string => month.format(new Date(iso));
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return `Today, ${time.format(d)}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time.format(d)}`;
  return d.getFullYear() === now.getFullYear() ? day.format(d) : dayYear.format(d);
}

export const placeText = (n: number): string => ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`;

export function outcome(g: HistoryGame): string {
  const you = g.players.find((p) => p.you);
  if (!g.finished) return 'Not finished';
  if (g.won) return 'You won';
  return you?.place && g.players.length > 2 ? `${placeText(you.place)} of ${g.players.length}` : 'You lost';
}
const opponent = (p: HistoryPlayer) => (p.bot ? `${p.name} (${p.bot} bot)` : p.name);
export function opponents(g: HistoryGame): string {
  const others = g.players.filter((p) => !p.you);
  const level = others[0]?.bot;
  if (level && others.length > 1 && others.every((p) => p.bot === level)) return `${list(others.map((p) => p.name))} (${level} bots)`;
  return list(others.map(opponent));
}

export function duelText({ games, wins }: Tally): string {
  return games === 0 ? 'Not played yet' : `${count(wins, 'win')} in ${count(games, 'game')}`;
}
export function duelStamp({ games, wins }: Tally): string | null {
  const losses = games - wins;
  if (games === 0) return null;
  return wins > losses ? 'You lead' : wins === losses ? 'Even' : 'You trail';
}

export function cheek(s: Stats): string {
  if (s.total.games === 0) return 'Nothing counted yet. The board is waiting.';
  if (s.total.wins === 0) return 'No win yet. The dice owe you one.';
  if (s.current_streak >= 3) return 'You are on a roll. The others are getting nervous.';
  if (s.traps_landed > s.times_trapped) return 'Nobody should trust your flags.';
  if (s.times_trapped > s.traps_landed) return 'You do like stepping on flags.';
  return 'Neat and tidy. Suspiciously tidy.';
}
