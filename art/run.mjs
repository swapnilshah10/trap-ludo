import { createRequire } from 'node:module'; import { writeFileSync, mkdirSync } from 'node:fs'; import { createServer } from 'vite';
const { chromium } = createRequire(new URL('../web/', import.meta.url))('playwright');
const exe = process.env.CHROME; // path of a Chrome that can use the GPU
export async function studio(work) { const v = await createServer({ root: import.meta.dirname, server: { port: 5196, strictPort: true, hmr: false }, logLevel: 'error' }); await v.listen();
  const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }); const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 400))); p.on('console', (m) => ['error', 'log'].includes(m.type()) && console.log(m.text().slice(0, 300)));
  mkdirSync('out', { recursive: true }); try { await p.goto('http://localhost:5196/'); await p.waitForFunction('window.ready', null, { timeout: 20000 }); await work(p, (n, d) => writeFileSync(`out/${n}.png`, Buffer.from(d.split(',')[1], 'base64'))); } finally { await b.close(); await v.close(); } }
