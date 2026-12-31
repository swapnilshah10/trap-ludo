// Fits words into a box. `measure` gives the width of a text at a size.
import { letters } from './words';

export interface Box { width: number; height: number; size: number; least: number; lead: number }

/** Greedy lines. A word that is wider than a whole line is cut between letters. */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer) <= width) { line = longer; continue; }
    if (line) lines.push(line);
    line = '';
    for (const letter of measure(word) <= width ? [word] : letters(word)) {
      if (line && measure(line + letter) > width) { lines.push(line); line = ''; }
      line += letter;
    }
  }
  return line ? [...lines, line] : lines;
}

/** Lines of about the same length read better than a long one and a single word. */
function even(lines: string[], width: number, measure: (s: string) => number): string[] {
  const text = lines.join(' ');
  let best = lines;
  for (let w = width; lines.length > 1 && w > width * 0.5; w -= width * 0.04) {
    const next = wrap(text, w, measure);
    if (next.length > lines.length || next.join(' ') !== text) break;
    best = next;
  }
  return best;
}

/** The biggest size at which the text fits. Words stay whole as long as they can. */
export function fit(text: string, box: Box, measure: (s: string, size: number) => number): { size: number; lines: string[] } {
  for (let size = box.size; ; size -= 4) {
    const at = (s: string) => measure(s, size);
    const whole = text.split(' ').every((w) => at(w) <= box.width);
    const lines = wrap(text, box.width, at);
    if ((whole && lines.length * size * box.lead <= box.height) || size <= box.least) return { size, lines: whole ? even(lines, box.width, at) : lines };
  }
}

/** One line: smaller first, then shorter. */
export function squeeze(text: string, width: number, size: number, measure: (s: string, size: number) => number): { size: number; text: string } {
  let s = size;
  while (measure(text, s) > width && s > size * 0.55) s -= 1;
  let shown = text;
  while (measure(shown, s) > width && shown !== '…') shown = `${letters(shown.replace(/…$/, '')).slice(0, -1).join('')}…`;
  return { size: s, text: shown };
}
