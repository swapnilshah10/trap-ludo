// Every text in the source against the dictionaries. The report lists what is
// still missing or no longer used: npx vitest run src/i18n
import { describe, expect, it } from 'vitest';
import type { Dictionary } from '.';
import gu from './gu';
import hi from './hi';
import mr from './mr';
import { collect, placeholders } from './texts';

// Folders whose English texts are final. A missing translation here fails;
// elsewhere it is only reported. When all are final, make this ['/'].
const FINAL = ['/tutorial/'];

const DICTIONARIES: Record<string, Dictionary> = { hi, mr, gu };
const SOURCES = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '!../**/*.test.*', '!../**/demo/**', '!./**'],
  { query: '?raw', import: 'default', eager: true },
);

const found = await Promise.all(Object.entries(SOURCES).map(([file, source]) => collect(file.replace('../', '/'), source)));
const uses = found.flatMap((f) => f.uses);
const used = new Set(uses.map((u) => u.text));
const digits = (text: string) => (text.replace(/\{\w+\}/g, '').match(/\d+/g) ?? []).sort();

const missing = (d: Dictionary, among = uses) =>
  [...new Map(among.filter((u) => !Object.hasOwn(d, u.text)).map((u) => [u.text, `${u.file}:${u.line} ${u.text}`])).values()];
const unused = (d: Dictionary) => Object.keys(d).filter((text) => !used.has(text));

const report = Object.entries(DICTIONARIES).map(([name, d]) => {
  const list = (title: string, items: string[]) => (items.length === 0 ? '' : `\n  ${title}:\n    ${items.join('\n    ')}`);
  const [m, u] = [missing(d), unused(d)];
  return `${name}: ${used.size} texts, ${m.length} missing, ${u.length} unused${list('missing', m)}${list('unused', u)}`;
}).join('\n');
console.log(report);

describe('the source', () => {
  it('hands t() plain texts with a value for each placeholder', () => {
    expect(uses.length).toBeGreaterThan(0);
    expect(found.flatMap((f) => f.mistakes)).toEqual([]);
  });
});

describe.each(Object.entries(DICTIONARIES))('%s', (_, d) => {
  it('has every text of the finished screens', () => {
    expect(missing(d, uses.filter((u) => FINAL.some((folder) => u.file.startsWith(folder))))).toEqual([]);
  });

  it('keeps placeholders and numbers', () => {
    for (const [text, translated] of Object.entries(d)) {
      expect(translated.trim(), text).not.toBe('');
      expect(placeholders(translated), text).toEqual(placeholders(text));
      expect(digits(translated), text).toEqual(digits(text));
    }
  });

  it('names buttons by the word that is on them', () => {
    for (const [text, translated] of Object.entries(d)) {
      if (/\btap Roll\b/i.test(text)) expect(translated, text).toContain(d.Roll);
      if (/\bTap Hide them\b/.test(text)) expect(translated, text).toContain(d['Hide them']);
    }
  });
});

describe('collect', () => {
  const of = (source: string) => collect('/x.tsx', `import { t } from './i18n';\n${source}`);

  it('finds texts anywhere, but not in comments or for another t', async () => {
    const { uses: texts, mistakes } = await of('// t(\'no\')\nconst a = <p title={t("It’s")}>{b ? t(`c`) : t(\'d {n}\', { n })}</p>;');
    expect(texts.map((u) => u.text)).toEqual(['It’s', 'c', 'd {n}']);
    expect(mistakes).toEqual([]);
    expect((await collect('/y.ts', "t('no')")).uses).toEqual([]);
  });

  it('reports texts it cannot read and values that are missing', async () => {
    const { mistakes } = await of("t(name); t(`a ${b}`); t('{n} left'); t('{n} left', { m: 1 });");
    expect(mistakes).toHaveLength(4);
  });
});
