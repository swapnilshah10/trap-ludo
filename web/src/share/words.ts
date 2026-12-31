// What the picture says. Whole sentences, so that they can be translated.
import { t } from '../i18n';
import type { Seat } from '../net/protocol';
import { type Game, isNear, type Moment, winnersOf } from './moment';

export interface Words { title: string; line: string }

const LONGEST = 16;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
/** Characters as people see them: an emoji of several parts is one. */
export const letters = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : [...text]);

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
export function tidyName(name: string | undefined): string {
  const all = letters((name ?? '').replace(/\s+/g, ' ').trim());
  if (all.length === 0) return t('Someone');
  const short = all.length > LONGEST ? `${all.slice(0, LONGEST - 1).join('').trimEnd()}…` : all.join('');
  return RTL.test(short) ? `\u2068${short}\u2069` : short; // keeps the sentence around it in order
}

export function wordsFor(m: Moment, game: Game, names: Record<Seat, string>): Words {
  const { you, view } = game;
  const name = (seat: Seat) => tidyName(names[seat]);
  const iWon = you !== null && winnersOf(view).includes(you);

  switch (m.kind) {
    case 'trap': {
      const owner = name(m.owner);
      const victim = name(m.victim);
      const near = isNear(m.toGo)
        ? m.toGo === 1 ? t('One step from home. Ouch.') : t('{n} steps from home. Ouch.', { n: m.toGo })
        : null;
      if (m.owner === you) {
        const title = {
          home: t('{name} fell into my trap', { name: victim }),
          freeze: t('I froze {name} solid', { name: victim }),
          swap: t('I swapped places with {name}', { name: victim }),
          steal: t('I stole a turn from {name}', { name: victim }),
        }[m.trap];
        return { title, line: near ?? (iWon ? t('And then I won.') : t('Worth it.')) };
      }
      if (m.victim === you) {
        const title = {
          home: t('I walked right into the trap of {name}', { name: owner }),
          freeze: t('{name} froze me solid', { name: owner }),
          swap: t('{name} swapped places with me', { name: owner }),
          steal: t('{name} stole my turn', { name: owner }),
        }[m.trap];
        return { title, line: near ?? (iWon ? t('I still won.') : t('Laugh now. I want a rematch.')) };
      }
      const title = {
        home: t('{victim} fell into the trap of {owner}', { victim, owner }),
        freeze: t('{owner} froze {victim} solid', { victim, owner }),
        swap: t('{owner} swapped places with {victim}', { victim, owner }),
        steal: t('{owner} stole a turn from {victim}', { victim, owner }),
      }[m.trap];
      return { title, line: near ?? t('Nobody saw it coming.') };
    }
    case 'bluff': {
      const owner = name(m.owner);
      if (m.caller !== you) return { title: t('{caller} saw through {owner}', { caller: name(m.caller), owner }), line: t('The flag was a fake.') };
      return {
        title: t('{name} bluffed. I did not blink.', { name: owner }),
        line: m.times > 1 ? t('I stepped on {n} fake flags in one game.', { n: m.times }) : t('I stepped on the flag. It was a fake.'),
      };
    }
    case 'comeback':
      return m.winner === you
        ? { title: t('Never count me out'), line: t('{n} steps behind, and I still won.', { n: m.behind }) }
        : { title: t('Never count {name} out', { name: name(m.winner) }), line: t('{n} steps behind, and still the winner.', { n: m.behind }) };
    case 'team': {
      const [a, b] = m.winners;
      const pair = { a: name(a ?? 0), b: name(b ?? 2) };
      if (iWon) return { title: t('We won this together'), line: t('{a} and {b}, partners in crime', pair) };
      return { title: t('{a} and {b} win', pair), line: you === null ? t('Partners in crime.') : t('We want a rematch.') };
    }
    case 'win': {
      const blitz = view.options.length === 'blitz';
      const winner = name(m.winner);
      if (iWon) return { title: t('I won!'), line: blitz ? t('It was a blitz game. My heart is still racing.') : t('The dice did what I told them.') };
      if (you === null) return { title: t('{name} wins!', { name: winner }), line: t('The others blame the dice.') };
      return { title: t('I lost. Rematch?'), line: t('{name} won this one.', { name: winner }) };
    }
  }
}

export interface DailyRun { number: number; rolls: number; streak: number; better_than: number | null }
export function dailyWords(d: DailyRun): Words {
  return {
    title: t('Daily board {number}', { number: d.number }),
    line: d.better_than !== null && d.better_than > 0 ? t('Better than {n}% of today’s players', { n: d.better_than })
      : d.streak > 1 ? t('{n} days in a row', { n: d.streak })
      : t('Can you do it in fewer?'),
  };
}
