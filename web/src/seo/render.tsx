// Writes the pages for search engines out of the built index.html. Only the
// build runs this, in Node with a small stand-in for the browser.
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrivacyPage } from '../account/PrivacyPage';
import { GuidePage } from '../ui/Guide';
import { Home } from '../ui/Home';
import { ArticlePage, articleOf } from './articles';
import { DailyMore } from './More';
import { CLIP } from './parts';
import { ARTICLES, BLOG, DAILY, GUIDE, HOME, LINKS, MAKING, ORIGIN, PAGES, POSTS, PRIVACY, SNAKES, TRANSLATIONS, type PageInfo } from './site';

const nothing = () => undefined;
// What the app shows at once in a new browser. The daily board depends on the
// day, so only its explanation is written.
const SCREENS: [PageInfo, ReactElement][] = [
  [HOME, <Home onLearn={nothing} onSettings={nothing} />],
  [GUIDE, <GuidePage onLearn={nothing} />],
  [DAILY, <div className="sr-only"><h1>Daily board</h1><DailyMore /></div>],
  [PRIVACY, <PrivacyPage onBack={nothing} />],
];

const GAME = {
  '@type': ['VideoGame', 'WebApplication'],
  '@id': `${ORIGIN}/#game`,
  name: 'Trap Ludo',
  url: `${ORIGIN}/`,
  description: HOME.description,
  image: `${ORIGIN}/og.jpg`,
  screenshot: `${ORIGIN}/img/trap-ludo-board.webp`,
  genre: ['Board game', 'Ludo'],
  applicationCategory: 'GameApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript',
  gamePlatform: 'Web browser',
  playMode: ['SinglePlayer', 'MultiPlayer'],
  numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 4 },
  inLanguage: ['en', 'hi', 'mr', 'gu'],
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  publisher: { '@type': 'Organization', name: 'silentkillerop.me', url: 'https://silentkillerop.me' },
};
const SITE = { '@type': 'WebSite', '@id': `${ORIGIN}/#site`, name: 'Trap Ludo', url: `${ORIGIN}/`, inLanguage: 'en' };

function facts(page: PageInfo): object {
  const url = ORIGIN + page.path;
  const isArticle = ARTICLES.includes(page) && page !== BLOG;
  if (page === HOME) return { '@context': 'https://schema.org', '@graph': [SITE, GAME] };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': isArticle ? 'Article' : 'WebPage', '@id': url, url, [isArticle ? 'headline' : 'name']: page.title, ...(isArticle && { author: GAME.publisher, publisher: GAME.publisher, image: GAME.screenshot, datePublished: '2027-01-01' }), description: page.description, inLanguage: page.lang ?? 'en', dateModified: page.changed, isPartOf: { '@id': SITE['@id'] }, about: { '@id': GAME['@id'] } },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trap Ludo', item: `${ORIGIN}/` },
          ...(POSTS.includes(page) ? [{ '@type': 'ListItem', position: 2, name: BLOG.link, item: ORIGIN + BLOG.path }] : []),
          { '@type': 'ListItem', position: POSTS.includes(page) ? 3 : 2, name: page.link, item: url },
        ],
      },
      ...(page === SNAKES || page === MAKING ? [{
        '@type': 'VideoObject', name: 'A hidden trap goes off in Trap Ludo', description: 'Thirteen seconds of a game of four. At the end a token steps on a hidden trap.',
        contentUrl: ORIGIN + CLIP.file, thumbnailUrl: ORIGIN + CLIP.poster, duration: `PT${CLIP.seconds}S`, uploadDate: '2027-01-01T00:00:00+05:30',
      }] : []),
    ],
  };
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** Replaces exactly one place, or fails the build. */
function swap(html: string, from: RegExp, to: string): string {
  if ((html.match(new RegExp(from.source, `${from.flags}g`)) ?? []).length !== 1) throw new Error(`index.html: expected ${from} once`);
  return html.replace(from, () => to);
}

function withHead(shell: string, page: PageInfo): string {
  const url = ORIGIN + page.path;
  const [title, text] = [escape(page.title), escape(page.description)];
  const same = TRANSLATIONS.find((pages) => pages.includes(page)) ?? [];
  const others = same.map((p) => `\n    <link rel="alternate" hreflang="${p.lang ?? 'en'}" href="${ORIGIN}${p.path}" />`).join('')
    + (same[0] ? `\n    <link rel="alternate" hreflang="x-default" href="${ORIGIN}${same[0].path}" />` : '');
  let html = swap(shell, /<title>.*?<\/title>/, `<title>${title}</title>\n    <link rel="canonical" href="${url}" />${others}`);
  html = swap(html, /<html lang="en">/, `<html lang="${page.lang ?? 'en'}">`);
  html = swap(html, /<meta name="description" content=".*?" \/>/, `<meta name="description" content="${text}" />\n    <meta name="robots" content="max-image-preview:large" />`);
  html = swap(html, /<meta property="og:title" content=".*?" \/>/, `<meta property="og:title" content="${title}" />\n    <meta property="og:url" content="${url}" />`);
  html = swap(html, /<meta property="og:description" content=".*?" \/>/, `<meta property="og:description" content="${text}" />`);
  return swap(html, /<\/head>/, `<script type="application/ld+json">${JSON.stringify(facts(page)).replaceAll('<', '\\u003c')}</script>\n  </head>`);
}

const ROOT = /<div id="root"><\/div>/;

function article(shell: string, page: PageInfo): string {
  // No script of the app, so nothing to load but the style and the fonts.
  const html = withHead(shell, page)
    .replace(/\s*<script type="module"[^>]*><\/script>/g, '')
    .replace(/\s*<link rel="modulepreload"[^>]*>/g, '')
    .replace(/\s*<noscript>.*?<\/noscript>/g, '');
  return swap(html, ROOT, renderToStaticMarkup(<ArticlePage {...articleOf(page)} />));
}

/** File name in dist → content. */
export function render(shell: string): Record<string, string> {
  const files: Record<string, string> = {};
  const name = (page: PageInfo) => `pages/${page.path.slice(1) || 'home'}.html`;
  for (const [page, screen] of SCREENS) {
    files[name(page)] = swap(withHead(shell, page), ROOT, `<div id="root"><div data-first>${renderToStaticMarkup(screen)}</div></div>`);
  }
  for (const page of ARTICLES) files[name(page)] = article(shell, page);

  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    PAGES.map((p) => `  <url><loc>${ORIGIN}${p.path}</loc><lastmod>${p.changed}</lastmod></url>\n`).join('')}</urlset>\n`;
  // Rooms and setup pages say "noindex" themselves, which a robot can only read if it may visit them.
  files['robots.txt'] = `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
  files['llms.txt'] = `# Trap Ludo\n\n> ${HOME.description}\n\nTrap Ludo is a free browser game for 1 to 4 players: Ludo with one snake and one ladder on each side of the board, and one hidden trap per player. It can be played online with friends by link, on one device, against bots, or as a daily puzzle. Languages: English, Hindi, Marathi, Gujarati.\n\n${
    LINKS.map(([name, pages]) => `## ${name}\n\n${pages.map((p) => `- [${p.link}](${ORIGIN}${p.path}): ${p.description}\n`).join('')}`).join('\n')}`;
  return files;
}
