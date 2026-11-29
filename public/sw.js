/*
 * Lets the app open with no signal. It keeps a copy of the pages and their code as they are
 * loaded, and serves that copy when the network does not answer. It never touches the app's
 * data: requests under /api go straight to the network, and the log keeps its own queue.
 */
const VERSION = "v2";
const PAGES = `pages-${VERSION}`, CODE = `code-${VERSION}`;
const WAIT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== PAGES && name !== CODE) await caches.delete(name);
    await self.clients.claim();
  })());
});

/**
 * The fonts. The page names every font file its styles declare, used on the first screen or not,
 * and they are all kept at once, so the next screen opened with no signal still draws in Barlow.
 * Only this site's own built files are accepted.
 */
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "precache" || !Array.isArray(data.urls)) return;
  const urls = data.urls.filter((u) => typeof u === "string" && new URL(u, self.location.origin).origin === self.location.origin && new URL(u, self.location.origin).pathname.startsWith("/_next/static/")).slice(0, 40);
  event.waitUntil((async () => {
    const cache = await caches.open(CODE);
    await Promise.all(urls.map(async (u) => { if (!(await cache.match(u))) { try { const res = await fetch(u); if (res.ok) await cache.put(u, res); } catch { /* next time */ } } }));
  })());
});

async function codeFirst(request) {
  const cache = await caches.open(CODE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

/** The network's answer if it comes in time; otherwise the copy kept from last time. */
async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), WAIT_MS))]);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request) ?? (request.mode === "navigate" ? await cache.match(new URL(request.url).pathname) : undefined);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // Built files carry a hash in their name and never change, so a kept copy is always right.
  event.respondWith(url.pathname.startsWith("/_next/static/") ? codeFirst(request) : networkFirst(request));
});
