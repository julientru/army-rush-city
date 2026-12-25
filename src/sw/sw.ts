// The service worker: it keeps every file of the site in the browser, so the game opens and plays
// with no internet. Vite builds it to dist/sw.js (no hash in its name, so the browser can find it
// again), and the offline plugin in vite.config.ts then writes the list of files to keep in place
// of __PRECACHE_FILES__, and a hash of all their contents in place of __CACHE_VERSION__. A new
// version of the site has a new hash, so the browser installs the new worker, which downloads the
// new files, takes over and deletes the old ones.
//
// - Pages (index.html, login.html, scores.html): the network first, so a new version shows as soon
//   as it is published; the kept copy if the network fails or takes more than 3 seconds.
// - Every other file of the site (scripts and styles with a hash in their name, icons): the kept
//   copy first, the network only if it isn't kept.
// - Supabase (accounts, scores, "still playing") is on another site and never goes through here:
//   accounts.ts already keeps the scores on this device until the internet is back.
export {};

declare const self: ServiceWorkerGlobalScope;

const VERSION = "__CACHE_VERSION__";
const FILES = "__PRECACHE_FILES__".split(",");
const PREFIX = "army-rush-city-";
const CACHE = PREFIX + VERSION;
const PAGE_TIMEOUT = 3000;

self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's HTTP cache, so the copy kept is the one on the server now.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** The kept copy, ignoring ?view=3d or ?debug in the address. */
async function kept(request: Request): Promise<Response | undefined> {
  const cache = await caches.open(CACHE);
  return (await cache.match(request)) ?? cache.match(request, { ignoreSearch: true });
}

/** Fetches and keeps a good answer for next time. */
async function fetchAndKeep(request: Request): Promise<Response> {
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    const copy = response.clone();
    void caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

async function page(request: Request): Promise<Response> {
  const timeout = new Promise<undefined>((resolve) => { setTimeout(() => { resolve(undefined); }, PAGE_TIMEOUT); });
  try {
    const fresh = await Promise.race([fetchAndKeep(request), timeout]);
    if (fresh) return fresh;
  } catch {
    // No internet: the kept copy below.
  }
  const copy = await kept(request);
  if (copy) return copy;
  // Not kept and the timeout won: wait for the network after all.
  return fetch(request);
}

async function file(request: Request): Promise<Response> {
  return (await kept(request)) ?? fetchAndKeep(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === "navigate" ? page(request) : file(request));
});
