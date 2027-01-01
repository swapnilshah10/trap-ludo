// Turns a scene into a PNG. The art is an SVG image; the letters are drawn on
// top, because an SVG image cannot use the fonts of the page. Both are drawn at
// full size, so nothing is ever scaled up.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { GameView, Seat } from '../net/protocol';
import { type Game, type Moment, winnersOf } from './moment';
import { dailyScene, footer, HEIGHT, type Label, type Place, type Scene, sceneFor, Table, WIDTH } from './scenes';
import { type Box, fit, squeeze } from './text';
import { INK, seatColour, seatDeep, WHITE } from './toys';
import { type DailyRun, dailyWords, tidyName, type Words, wordsFor } from './words';

const FONT = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif";
const fontOf = (size: number, weight = 600) => `${weight} ${size}px ${FONT}`;

export interface Card { scene: Scene; words: Words; places: Place[]; streak: number | null; link: string }

export function placesOf(view: GameView, names: Record<Seat, string>): Place[] {
  const winners = winnersOf(view);
  const order = [...winners, ...view.ranking.filter((s) => !winners.includes(s))];
  return order.map((seat, i) => ({ seat, name: tidyName(names[seat]), place: view.options.teams ? (winners.includes(seat) ? 1 : 2) : i + 1 }));
}

export function gameCard(moment: Moment, game: Game, names: Record<Seat, string>, link: string): Card {
  const places = placesOf(game.view, names);
  return { scene: sceneFor(moment, places.map((p) => p.seat), game.you), words: wordsFor(moment, game, names), places, streak: null, link };
}
export const dailyCard = (run: DailyRun, link: string): Card =>
  ({ scene: dailyScene(run.rolls), words: dailyWords(run), places: [], streak: run.streak, link });

// The heads take their colours from the page. In the picture these are always
// the light ones, also when the app is dark.
const LIGHT: Record<string, string> = {
  '--ink': INK, '--outline': INK, '--paper': WHITE, '--rim': 'transparent',
  ...Object.fromEntries([0, 1, 2, 3].flatMap((s) => [[`--seat-${s}`, seatColour(s)], [`--seat-deep-${s}`, seatDeep(s)]])),
};

/** `scale` pixels for each unit of the scene. */
export function svgOf(card: Card, scale: number): string {
  const box = document.createElement('div');
  const root = createRoot(box);
  const { back, art } = card.scene;
  flushSync(() => root.render(
    <svg xmlns="http://www.w3.org/2000/svg" width={WIDTH * scale} height={HEIGHT * scale} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <rect width={WIDTH} height={HEIGHT} fill={back} />
      <Table />
      {art}
      {footer(card.places, card.streak, card.link).art}
    </svg>,
  ));
  const text = new XMLSerializer().serializeToString(box.firstElementChild!);
  root.unmount();
  return text.replace(/var\((--[\w-]+)[^)]*\)/g, (all, name: string) => LIGHT[name] ?? all);
}

/** An SVG image may not load other files, so its pictures travel inside it. */
async function withPictures(svg: string): Promise<string> {
  const names = [...new Set(svg.match(/\/art\/[\w-]+\.webp/g))];
  const data = await Promise.all(names.map(async (name) => {
    const blob = await (await fetch(name)).blob();
    return new Promise<string>((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  }));
  return names.reduce((text, name, i) => text.replaceAll(name, data[i]!), svg);
}

async function imageOf(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

type Ctx = CanvasRenderingContext2D;
const measureIn = (ctx: Ctx, weight?: number) => (s: string, size: number) => { ctx.font = fontOf(size, weight); return ctx.measureText(s).width; };

function drawLabel(ctx: Ctx, { text, x, y, width, height, size, colour, turn = 0, align = 'center' }: Label): void {
  const fitted = squeeze(text, width, size, measureIn(ctx));
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.font = fontOf(fitted.size);
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.fillText(fitted.text, align === 'left' ? -width / 2 : 0, fitted.size * 0.05);
  ctx.restore();
}

const TITLE: Box = { width: 960, height: 268, size: 132, least: 60, lead: 1.02 };
const LINE: Box = { width: 960, height: 60, size: 48, least: 32, lead: 1.15 };

async function drawAt(card: Card, scale: number): Promise<File> {
  await Promise.resolve(); // flushSync does nothing inside an effect of the caller
  const { scene, words } = card;
  const labels = [...scene.labels, ...footer(card.places, card.streak, card.link).labels];
  const everything = [words.title, words.line, ...labels.map((l) => l.text)].join(' ');
  const [image] = await Promise.all([
    withPictures(svgOf(card, scale)).then(imageOf),
    // Without the font, the next one in the list is used.
    Promise.all([500, 600].map((w) => document.fonts.load(fontOf(100, w), everything))).catch(() => undefined),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * scale;
  canvas.height = HEIGHT * scale;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';

    const title = fit(words.title, TITLE, measureIn(ctx));
    const line = fit(words.line, LINE, measureIn(ctx, 500));
    const write = (lines: string[], size: number, lead: number, weight: number, from: number): number => {
      ctx.font = fontOf(size, weight);
      ctx.fillStyle = scene.onBack;
      ctx.textAlign = 'center';
      lines.forEach((text, i) => ctx.fillText(text, WIDTH / 2, from + (i + 0.5) * size * lead));
      return from + lines.length * size * lead;
    };
    const high = title.lines.length * title.size * TITLE.lead;
    const below = write(title.lines, title.size, TITLE.lead, 600, 56 + (TITLE.height - high) / 2);
    write(line.lines, line.size, LINE.lead, 500, below + 14);
    for (const label of labels) drawLabel(ctx, label);

    // A canvas that is too big for the phone stays empty, without an error.
    if (ctx.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] !== 255) throw new Error('empty canvas');
    const blob = await new Promise<Blob | null>((done) => { canvas.toBlob(done, 'image/png'); });
    if (!blob) throw new Error('no picture');
    return new File([blob], 'trap-ludo.png', { type: 'image/png' });
  } finally {
    canvas.width = 0; // gives the memory back at once
  }
}

/** 2160 x 2700, or 1080 x 1350 where the phone cannot do that. */
export const drawCard = (card: Card): Promise<File> => drawAt(card, 2).catch(() => drawAt(card, 1));
