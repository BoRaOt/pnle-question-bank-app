// Service worker: makes the app work offline.
// Only files of this site are stored. Nothing is sent anywhere.
//
// Two caches:
//  - the app shell, named by APP_VERSION (bump it when app files change);
//  - the question data, named by the data version the page passes in
//    "?v=" (app version + a hash of PUBLISHED-FROM.json). When a new
//    export is published, the page asks for new names and old data caches
//    are deleted. Progress lives elsewhere (localStorage) and is kept.

const APP_VERSION = '2.3.0';
const SHELL_CACHE = `pnleqb-shell-${APP_VERSION}`;
const DATA_PREFIX = 'pnleqb-data-';

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'PUBLISHED-FROM.json',
  'docs/NOT-OFFICIAL.md',
  'docs/ATTRIBUTION.md',
  'app/css/app.css',
  'app/js/main.js',
  'app/js/app.js',
  'app/js/lessons.js',
  'app/js/offline.js',
  'app/js/engine/cards.js',
  'app/js/engine/data.js',
  'app/js/engine/exam.js',
  'app/js/engine/plan.js',
  'app/js/engine/review.js',
  'app/js/engine/select.js',
  'app/js/engine/session.js',
  'app/js/engine/stats.js',
  'app/js/engine/store.js',
  'app/js/engine/tos.js',
  'app/js/engine/transfer.js',
  'app/js/engine/util.js',
  'app/js/ui/actions.js',
  'app/js/ui/cards.js',
  'app/js/ui/dom.js',
  'app/js/ui/exam.js',
  'app/js/ui/feedback.js',
  'app/js/ui/learn.js',
  'app/js/ui/md.js',
  'app/js/ui/progress.js',
  'app/js/ui/quiz.js',
  'app/js/ui/rapid.js',
  'app/js/ui/screens.js',
  'app/js/ui/settings.js',
  'app/js/ui/tabs.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

const VERSION_RE = /^[0-9A-Za-z.-]{1,40}$/;

// Also kept for offline use at install: the "Covered in" pointers, the
// flashcards and the diagrams that data/questions/index.json lists.
const INDEX = 'data/questions/index.json';
const SAFE = /^(?:data\/videos\.json|data\/flashcards\/NP[1-5]\.json|images\/NP[1-5]\/[A-Za-z0-9-]{1,40}\/[A-Za-z0-9-]{1,40}\.(?:svg|webp|png|jpe?g))$/;

function dataFiles(index) {
  const out = [];
  if (index && index.video_pointers && index.video_pointers.total > 0) out.push('data/videos.json');
  for (const [s, v] of Object.entries((index && index.flashcards && index.flashcards.subjects) || {})) if (v && v.cards > 0) out.push(`data/flashcards/${s}.json`);
  for (const f of (index && index.diagrams && Array.isArray(index.diagrams.files) ? index.diagrams.files : [])) out.push(f);
  return out.filter((f) => SAFE.test(f));
}

async function precacheData(cache) {
  try {
    const res = await fetch(INDEX, { cache: 'reload' });
    if (!res.ok) return;
    const files = dataFiles(await res.clone().json());
    await cache.put(INDEX, res);
    await Promise.all(files.map((f) => cache.add(new Request(f, { cache: 'reload' })).catch(() => null)));
  } catch {
    // the data is cached when it is first used instead
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' })));
        await precacheData(cache);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('pnleqb-shell-') && name !== SHELL_CACHE) await caches.delete(name);
      if (name.startsWith(DATA_PREFIX) && !name.startsWith(`${DATA_PREFIX}${APP_VERSION}-`)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// The page tells which data version is current; older data caches go.
self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type !== 'data-version' || !VERSION_RE.test(String(msg.version))) return;
  const keep = DATA_PREFIX + msg.version;
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(DATA_PREFIX) && name !== keep) await caches.delete(name);
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never handle other sites
  const scope = new URL(self.registration.scope);
  const path = url.pathname.slice(scope.pathname.length);

  if (path === 'PUBLISHED-FROM.json') {
    event.respondWith(networkFirst(req, SHELL_CACHE, true));
    return;
  }
  if (/^(data|docs|images)\//.test(path)) {
    const v = url.searchParams.get('v');
    if (v && VERSION_RE.test(v)) event.respondWith(cacheFirst(req, DATA_PREFIX + v));
    else event.respondWith(networkFirst(req, SHELL_CACHE, false));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('index.html')) || (await caches.match('./'))));
    return;
  }
  event.respondWith(cacheFirst(req, SHELL_CACHE));
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
    return res;
  } catch (err) {
    // Offline: a copy kept at install (without "?v=") is better than nothing.
    const any = await caches.match(req, { ignoreSearch: true });
    if (any) return any;
    throw err;
  }
}

async function networkFirst(req, cacheName, ignoreSearch) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok && res.type === 'basic') await cache.put(ignoreSearch ? new URL(req.url).pathname : req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch })) || (await caches.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    throw err;
  }
}
