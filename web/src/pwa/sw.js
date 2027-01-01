// The service worker. Vite fills in the three constants at build time; see
// serviceWorker() in vite.config.ts. Each version of the app has a cache of its
// own with one complete set of files, so old and new files never mix.
const VERSION = __VERSION__;
const FILES = __FILES__; // everything the app needs to start and to play offline
const ENTRY = __ENTRY__; // named in the index.html of this version

// Raise this whenever an older page cannot understand the server any more (see
// net/protocol.ts). Pages of an older format then reload at once, even during
// a game, because their board would crash. The seat is kept.
const FORMAT = 2;

const PREFIX = 'trap-ludo-';
const SAME_FORMAT = `${PREFIX}f${FORMAT}-`;
const CACHE = SAME_FORMAT + VERSION;

const otherCaches = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
const isTooOld = (name) => !name.startsWith(SAME_FORMAT);

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('message', (event) => { if (event.data === 'take-over') self.skipWaiting(); });
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) return;
  // Pages of the app have no dot in their address; /robots.txt and the like do.
  if (request.mode === 'navigate') {
    if (!url.pathname.includes('.')) event.respondWith(page(request));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(asset(request));
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(own(url.pathname).then((hit) => hit ?? fetch(request)));
  }
});

const own = async (path) => (await caches.open(CACHE)).match(path);

async function install() {
  const cache = await caches.open(CACHE);
  // A deploy may happen while we load. Then the page belongs to another
  // version, and this install fails; the browser tries again later.
  // Not '/': that page already holds the text of the start page.
  const index = await fetch('/index.html', { cache: 'reload' });
  if (!index.ok || !(await index.clone().text()).includes(ENTRY)) throw new Error('Another version is being deployed');
  await Promise.all([
    cache.put('/', index),
    cache.addAll(FILES.map((path) => new Request(path, path.startsWith('/assets/') ? {} : { cache: 'reload' }))),
  ]);
  await keepExtras(cache);
  if ((await otherCaches()).some(isTooOld)) await self.skipWaiting();
}

// Files that were loaded on demand, such as the language of the player, must be
// there in the new version too. Their names are the same but for the hash.
const EXTRAS = __EXTRAS__;
async function keepExtras(cache) {
  const used = new Set();
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    for (const { url } of await (await caches.open(name)).keys()) used.add(stem(new URL(url).pathname));
  }
  await Promise.all(EXTRAS.filter((path) => used.has(stem(path))).map((path) => cache.add(path).catch(() => undefined)));
}
const stem = (path) => path.replace(/-[\w-]{8}(\.\w+)$/, '$1');

async function activate() {
  const names = await otherCaches();
  const old = names.filter(isTooOld);
  // Another tab may still show the version before this one, so that cache stays.
  const before = names.filter((name) => !isTooOld(name)).slice(0, -1);
  await Promise.all([...old, ...before].map((name) => caches.delete(name)));
  await self.clients.claim();
  if (old.length === 0) return;
  // Not awaited: the new pages wait for this worker to be active.
  for (const page of await self.clients.matchAll({ type: 'window' })) void page.navigate(page.url).catch(() => undefined);
}

// The server first, so that a new release shows at once. The kept page is for
// players who are offline, or whose connection is slow.
const PATIENCE = 2500; // milliseconds
async function page(request) {
  const kept = await own('/');
  if (!kept) return fetch(request);
  const fresh = fetch(request).then((response) => (response.ok ? response : kept), () => kept);
  return Promise.race([fresh, new Promise((done) => setTimeout(done, PATIENCE, kept))]);
}

// The names carry a hash, so any cache that has the file has the right one.
async function asset(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // The server answers unknown paths with the page; never keep that as an asset.
  if (response.ok && !(response.headers.get('content-type') ?? '').includes('text/html')) {
    const copy = response.clone();
    void caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}
