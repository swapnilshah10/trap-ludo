// Colours have a role in tokens.css, so that both themes stay complete. Only
// art that looks the same in both themes may have fixed colours.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const ALLOWED = [
  /^styles\/tokens\.css$/,
  /^board\/(colours\.css|Emblem\.tsx|BoardArt\.tsx|LinkArt\.tsx|Pieces\.tsx|Scene\.tsx|TrapIcon\.tsx)$/,
  /^ui\/art\/(Hero|ink|stickers)\.tsx$/,
  /^account\/art\.tsx$/,
  /^share\/(toys|scenes|draw)\.tsx$/,
  /(^|\/)demo\//,
  /\.test\.tsx?$/,
];
const COLOUR = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgb|hsl)a?\(|(?:color|background|stroke)\s*[:=]\s*["']?(?:white|black|red|gr[ae]y)\b/g;

it('has no fixed colours outside the tokens and the list of art files', () => {
  const found = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.(css|tsx?)$/.test(path) && !ALLOWED.some((rule) => rule.test(path)))
    .flatMap((path) => (readFileSync(join(SRC, path), 'utf8').match(COLOUR) ?? []).map((colour) => `${path}: ${colour}`));
  expect(found).toEqual([]);
});

it('gives every colour a value in both themes', () => {
  const css = readFileSync(join(SRC, 'styles/tokens.css'), 'utf8');
  const block = (from: string) => css.slice(css.indexOf(from)).split('\n}')[0]!;
  const names = (text: string) => [...text.matchAll(/(--[\w-]+):\s*(?:#|rgb|transparent)/g)].map((m) => m[1]!).filter((n) => n !== '--on-fill');
  const light = names(block(":root, [data-look='light'] {"));
  expect(light.length).toBeGreaterThan(30);
  expect(names(block(":root[data-theme='dark'] {")).sort()).toEqual(light.sort());
});
