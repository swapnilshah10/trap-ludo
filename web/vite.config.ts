import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

// Loaded only when used: other languages and other alphabets of the fonts.
const ON_DEMAND = /^\/assets\/((hi|mr|gu)-.*\.js|.*-(cyrillic|cyrillic-ext|greek|greek-ext|hebrew|vietnamese|symbols|math)-.*\.woff2?)$/;
// Needed by browsers and other sites, but not to play.
const NOT_KEPT = /^\/(og|screens|icons\/icon-1024|robots|sitemap)/;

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
      const hash = createHash('sha256');
      const built = Object.values(bundle).filter((f) => !f.fileName.endsWith('.map'));
      const index = built.find((f) => f.fileName === 'index.html');
      const main = built.find((f) => f.type === 'chunk' && f.isEntry);
      if (index?.type !== 'asset' || !main) throw new Error('The build has no page or no entry');
      for (const f of built.sort((a, b) => (a.fileName < b.fileName ? -1 : 1))) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);

      const still = readdirSync(publicDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.startsWith('.'))
        .map((f) => join(f.parentPath, f.name).slice(publicDir.length).replaceAll('\\', '/'))
        .filter((path) => !NOT_KEPT.test(path))
        .sort();
      for (const path of still) hash.update(path).update(readFileSync(join(publicDir, path)));

      const assets = built.map((f) => `/${f.fileName}`).filter((path) => path !== '/index.html');
      const source = readFileSync(join(import.meta.dirname, 'src/pwa/sw.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__FILES__', JSON.stringify([...assets.filter((path) => !ON_DEMAND.test(path)), ...still]))
        .replace('__EXTRAS__', JSON.stringify(assets.filter((path) => ON_DEMAND.test(path))))
        .replace('__ENTRY__', JSON.stringify(main.fileName));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// TRAP_SERVER points the dev proxy at another game server, e.g. 127.0.0.1:5092.
export default defineConfig(({ mode }) => {
  const server = loadEnv(mode, '.', 'TRAP_').TRAP_SERVER ?? '127.0.0.1:5090';
  return {
    plugins: [react(), serviceWorker()],
    // Fonts stay files: the server's Content-Security-Policy allows none in data URLs.
    build: { assetsInlineLimit: (file) => (/\.(woff2?|wasm)$/.test(file) ? false : undefined) },
    server: { proxy: { '/ws': { target: `ws://${server}`, ws: true }, '/api': `http://${server}` } },
  };
});
