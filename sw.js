// SUNSCAR service worker (roadmap 4.2, docs/tech/PHASE4.md P4-B). Hand-written, no Workbox.
// The build (scripts/vite-sw.ts) replaces the @@ tokens in dist/sw.js; an unstamped copy (dev server) does nothing.
//
// - Install: precache this build with cache: 'reload' (atomic addAll). Never skipWaiting on its own: the page asks
//   (same build → silently; another build → only after the player taps UPDATE READY on the start screen).
// - Navigations: network-first (cache: 'no-cache'); offline → the precached page asked for (guide.html), else this
//   version's precached index.html (query ignored).
//   A network HTML is never written into the cache: it may name assets this cache does not hold.
// - Precached files (hashed assets, icons, manifest): cache-first; anything else goes to the network untouched.
// - Activate: delete other sunscar-* caches only (the origin is shared with other GitHub Pages projects).
// - Kill switch: ./sw-kill.json {"kill":true} → delete sunscar-* caches, unregister, pass everything through.
const VERSION = "fdcbcde-bf9ce4ec";
const BUILD = "fdcbcde";
const PRECACHE = ["./apple-touch-icon.png","./assets/campaign-CPDMA4Eo.css","./assets/campaign-yOUuaxhi.js","./assets/de--j12YboN.js","./assets/es-DCm40yj1.js","./assets/fr-BCW3zo_6.js","./assets/index-BNsxoEKC.css","./assets/index-DSmXH0yC.js","./assets/ja-DNLDWG07.js","./assets/music-hRGGc1Va.js","./assets/pl-1th2T-5A.js","./assets/pt-Wb-nD2Y2.js","./assets/replayWorker-CzeY8g0n.js","./assets/tr-CxZBB2NH.js","./assets/uk-DpNoe7tO.js","./favicon.svg","./guide.html","./icon-192.png","./icon-512.png","./icon-maskable-512.png","./index.html","./manifest.webmanifest"];
const STAMPED = !VERSION.startsWith('@@');
const PREFIX = 'sunscar-';
const CACHE = PREFIX + VERSION;
const NAV_TIMEOUT_MS = 6000;

const abs = (u) => new URL(u, self.location.href).href;
const PRECACHED = new Set(PRECACHE.map(abs));
const INDEX = abs('./index.html');
let killed = false;

async function dropCaches(keep) {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== keep) await caches.delete(k);
}

/** Fetch the kill file; on {"kill":true} retire this worker. A failed fetch (offline) changes nothing. */
async function checkKill() {
  try {
    const res = await fetch(abs('./sw-kill.json'), { cache: 'no-store' });
    if (!res.ok) return;
    const body = await res.json();
    if (!body || body.kill !== true) return;
    killed = true;
    await dropCaches(null);
    await self.registration.unregister();
  } catch { /* offline or malformed: keep going */ }
}

self.addEventListener('install', (event) => {
  if (!STAMPED) return;
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(abs(u), { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  if (!STAMPED) return;
  event.waitUntil(dropCaches(CACHE).then(checkKill));
});

self.addEventListener('message', (event) => {
  const d = event.data;
  if (!d || typeof d !== 'object') return;
  if (d.type === 'version' && event.ports[0]) event.ports[0].postMessage({ version: VERSION, build: BUILD });
  if (d.type === 'skipWaiting') void self.skipWaiting();
});

async function navigate(event) {
  const network = fetch(event.request, { cache: 'no-cache' });
  network.catch(() => {}); // a late failure after the timeout fallback is not an error
  const url = new URL(event.request.url);
  const bare = url.origin + url.pathname;
  const page = PRECACHED.has(bare) ? bare : INDEX; // a second page (guide.html) keeps its own offline copy
  const cached = await caches.open(CACHE).then((c) => c.match(page, { ignoreSearch: true, ignoreVary: true })).catch(() => undefined);
  if (!cached) return network;
  // a hung connection (lie-fi) falls back to this version's HTML after a while; the build stays consistent
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), NAV_TIMEOUT_MS); });
  try {
    const res = await Promise.race([network, timeout]);
    return res || cached;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
  }
}

// ignoreVary: a precache request carries no Origin header, a module script request does (servers send Vary: Origin)
async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
  return hit || fetch(request);
}

self.addEventListener('fetch', (event) => {
  if (!STAMPED || killed) return;
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (req.mode === 'navigate') {
    event.waitUntil(checkKill());
    event.respondWith(navigate(event));
    return;
  }
  const bare = url.origin + url.pathname;
  if (PRECACHED.has(bare)) event.respondWith(fromCache(req));
});
