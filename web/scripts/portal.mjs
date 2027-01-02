// Builds and zips the game for a portal: node scripts/portal.mjs playgama|y8
// Output: dist-<portal>/ and dist-<portal>.zip. VITE_Y8_APP_ID=<id> starts the Y8 SDK.
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const portal = process.argv[2];
if (portal !== 'playgama' && portal !== 'y8') throw new Error('usage: node scripts/portal.mjs playgama|y8');
const web = resolve(import.meta.dirname, '..');
const out = join(web, `dist-${portal}`);

rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['vite', 'build', '--mode', portal, '--outDir', out], { cwd: web, stdio: 'inherit' });

// Pictures and files that only the website uses.
for (const name of readdirSync(out)) {
  if (['og.jpg', 'img', 'screens', 'icons', 'manifest.webmanifest'].includes(name) || /^[0-9a-f]{32}\.txt$/.test(name)) {
    rmSync(join(out, name), { recursive: true });
  }
}

const page = join(out, 'index.html');
let html = readFileSync(page, 'utf8')
  .replace(/<meta (?:property="og:|name="(?:twitter:|description|apple-|mobile-web))[^>]*>\s*/g, '')
  .replace(/<title>.*?<\/title>/, '<title>Trap Ludo</title>');
if (portal === 'playgama') {
  cpSync(join(web, 'portal/playgama'), out, { recursive: true });
  // Bridge comes before any code of the game.
  html = html.replace('<head>', '<head>\n    <script src="./playgama-bridge.js"></script>');
}
writeFileSync(page, html);

rmSync(`${out}.zip`, { force: true });
execFileSync('zip', ['-qrX', `${out}.zip`, '.'], { cwd: out });
