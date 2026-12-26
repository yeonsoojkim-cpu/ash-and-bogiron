'use strict';

// Offline copy of the game for phones.
// The network always wins: every file is asked for again on every visit and the copy is only used when
// the network fails or stalls. A new version can therefore never be hidden by an old copy, and no list
// or version number has to be updated here for a release.
const CACHE = 'ash-bogiron-files-v37';
const STALL_MS = 4000;
const HOME = new URL('index.html', self.registration.scope).href;
let useCopiesUntil = 0; // the page itself came from the copy: take its parts from there too

function keyFor(request) {
  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    const scope = new URL(self.registration.scope).pathname;
    return url.pathname === scope || url.pathname === scope + 'index.html' ? HOME : null;
  }
  return request.url;
}

// Wi-Fi sign-in pages answer with a redirect to something that is not the game
function isGood(res) {
  return res && res.ok && res.type === 'basic' && !res.redirected;
}

async function fromNetwork(url, cache) {
  // Pictures may use the browser's own short-lived copy; code is always checked with the server
  const isPicture = /\/assets\//.test(url);
  const res = await fetch(url, isPicture ? {} : { cache: 'no-cache' });
  if (isGood(res)) await cache.put(url, res.clone()).catch(() => {});
  return res;
}

async function answer(event, key) {
  const cache = await caches.open(CACHE);
  const copy = await cache.match(key);
  if (copy && Date.now() < useCopiesUntil && key !== HOME) return copy;
  const network = fromNetwork(key, cache);
  event.waitUntil(network.catch(() => {}));
  if (!copy) return network;
  const first = await Promise.race([network.catch(() => null), new Promise(done => setTimeout(done, STALL_MS, null))]);
  if (isGood(first)) {
    if (key === HOME) useCopiesUntil = 0;
    return first;
  }
  if (key === HOME) useCopiesUntil = Date.now() + 20000;
  return copy;
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => fromNetwork(HOME, cache))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event =>
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope) || request.headers.has('range')) return;
  const key = keyFor(request);
  if (key) event.respondWith(answer(event, key));
});

// The page sends every file it uses. Fetch what is missing, a few at a time, and drop what is no longer used.
async function keep(files, client) {
  const cache = await caches.open(CACHE);
  const wanted = files.map(f => new URL(f, self.registration.scope).href);
  const queue = [];
  for (const url of wanted) if (!(await cache.match(url))) queue.push(url);
  let failed = 0;
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      while (queue.length) {
        const url = queue.shift();
        const ok = await fromNetwork(url, cache).then(isGood).catch(() => false);
        if (!ok) failed++;
      }
    })
  );
  if (failed) return; // try again on the next visit, and keep everything until then
  for (const request of await cache.keys()) if (!wanted.includes(request.url)) await cache.delete(request);
  if (client) client.postMessage({ type: 'offline_ready' });
}

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'keep') event.waitUntil(keep(event.data.files, event.source));
});
