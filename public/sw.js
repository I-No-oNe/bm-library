// Offline-first caching. Hashed build files never change, so they come straight from the cache;
// pages and data files are served from the cache and refreshed in the background.
// Supabase requests are not touched: the app caches those rows in IndexedDB itself.
const CACHE = "bm-library-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET") return;
  const sameOrigin = url.origin === location.origin;
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!sameOrigin && !fonts) return;

  if (sameOrigin && url.pathname.includes("/assets/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetchAndStore(req)));
  } else {
    e.respondWith(
      caches.match(req, { ignoreSearch: req.mode === "navigate" }).then((hit) => {
        const fresh = fetchAndStore(req);
        if (hit) fresh.catch(() => {}); // offline: the cached copy is enough
        return hit || fresh;
      }),
    );
  }
});

async function fetchAndStore(req) {
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}
