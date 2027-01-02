import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
// @ts-expect-error jsdom has no types of its own, and this one use needs none.
import { JSDOM } from 'jsdom';
import { createServer, defineConfig, loadEnv, type Plugin } from 'vite';

// Loaded only when used: other languages and other alphabets of the fonts.
const ON_DEMAND = /^\/assets\/((hi|mr|gu)-.*\.js|.*-(cyrillic|cyrillic-ext|greek|greek-ext|hebrew|vietnamese|symbols|math)-.*\.woff2?|noto-sans-(devanagari|gujarati)-.*\.woff2)$/;
// Needed by browsers and other sites, but not to play.
// theme.js and ga.js are kept under their names with a hash, see below.
const NOT_KEPT = /^\/(theme\.js|ga\.js|og|img|screens|icons\/icon-1024|[0-9a-f]{32}\.txt)/; // the last one is the public key for IndexNow

/** Writes sw.js with the list of files of this build, and preloads the app chunk. */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'trap-ludo-service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) { publicDir = config.publicDir; },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const chunks = Object.values(bundle ?? {}).filter((f) => f.type === 'chunk');
        const start = chunks.find((f) => f.facadeModuleId?.endsWith('/src/start.tsx'));
        const known = chunks.find((f) => f.isEntry)?.imports ?? [];
        return (start ? [start.fileName, ...start.imports.filter((file) => !known.includes(file))] : []).map((file) => ({
          tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${file}` }, injectTo: 'head' as const,
        }));
      },
    },
    generateBundle(_options, bundle) {
      // The page and its two scripts belong together, but the network in front of
      // the server keeps files for an hour. With a hash in its name a new one shows at once.
      const page = bundle['index.html'];
      const scripts = ['theme', 'ga'].map((name) => {
        const source = readFileSync(join(publicDir, `${name}.js`), 'utf8');
        const file = `assets/${name}-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`;
        if (page?.type !== 'asset' || !String(page.source).includes(`src="/${name}.js"`)) throw new Error(`The page does not load ${name}.js`);
        page.source = String(page.source).replace(`src="/${name}.js"`, `src="/${file}"`);
        this.emitFile({ type: 'asset', fileName: file, source });
        return file;
      });

      const hash = createHash('sha256');
      const built = Object.values(bundle).filter((f) => !f.fileName.endsWith('.map'));
      const index = built.find((f) => f.fileName === 'index.html');
      const main = built.find((f) => f.type === 'chunk' && f.isEntry);
      if (index?.type !== 'asset' || !main) throw new Error('The build has no page or no entry');
      for (const file of scripts) hash.update(file);
      for (const f of built.sort((a, b) => (a.fileName < b.fileName ? -1 : 1))) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);

      const still = readdirSync(publicDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.startsWith('.'))
        .map((f) => join(f.parentPath, f.name).slice(publicDir.length).replaceAll('\\', '/'))
        .filter((path) => !NOT_KEPT.test(path))
        .sort();
      for (const path of still) hash.update(path).update(readFileSync(join(publicDir, path)));

      const assets = [...new Set([...built.map((f) => f.fileName), ...scripts])].map((file) => `/${file}`).filter((path) => path !== '/index.html');
      const source = readFileSync(join(import.meta.dirname, 'src/pwa/sw.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__FILES__', JSON.stringify([...assets.filter((path) => !ON_DEMAND.test(path)), ...still]))
        .replace('__EXTRAS__', JSON.stringify(assets.filter((path) => ON_DEMAND.test(path))))
        .replace('__ENTRY__', JSON.stringify(main.fileName));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Writes the pages for search engines, sitemap.xml, robots.txt and llms.txt; see src/seo. */
function searchPages(): Plugin {
  let outDir = '';
  return {
    name: 'trap-ludo-search-pages',
    apply: 'build',
    configResolved(config) { outDir = join(config.root, config.build.outDir); },
    async closeBundle() {
      // The screens read the address and the storage while they are loaded.
      const { window } = new JSDOM('', { url: 'https://trapludo.in/' });
      for (const name of ['window', 'document', 'location', 'history', 'localStorage', 'sessionStorage', 'navigator'] as const) {
        Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true });
      }
      const vite = await createServer({ configFile: false, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null } });
      try {
        const { render } = await vite.ssrLoadModule('/src/seo/render.tsx') as typeof import('./src/seo/render');
        for (const [file, text] of Object.entries(render(readFileSync(join(outDir, 'index.html'), 'utf8')))) {
          mkdirSync(dirname(join(outDir, file)), { recursive: true });
          writeFileSync(join(outDir, file), text);
        }
      } finally {
        await vite.close();
      }
    },
  };
}

// TRAP_SERVER points the dev proxy at another game server, e.g. 127.0.0.1:5092.
export default defineConfig(({ mode }) => {
  const server = loadEnv(mode, '.', 'TRAP_').TRAP_SERVER ?? '127.0.0.1:5090';
  return {
    plugins: [react(), serviceWorker(), searchPages()],
    // Fonts stay files: the server's Content-Security-Policy allows none in data URLs.
    build: { assetsInlineLimit: (file) => (/\.(woff2?|wasm)$/.test(file) ? false : undefined) },
    server: { proxy: { '/ws': { target: `ws://${server}`, ws: true }, '/api': `http://${server}` } },
  };
});
