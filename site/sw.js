/* Funky Orbit web app: works offline in a sports hall without (good) wifi, on every page.
   Pages and data.json come from the network when possible, otherwise the last copy we got.
   Scripts, styles and fonts (all our own) come from the cache first. The cache name is set by tools/release.py. */
const VERSION = "fo-site-4.2.1-7577d1";
const PAGES = ["/", "/stats/", "/patterns/", "/gen/", "/gen/ours/", "/names/", "/wish/", "/rules/", "/changes/", "/request/"];
const FILES = [
  ...PAGES,
  "/app.js?v=4.2.1-7577d1",
  "/stats/stats.js?v=4.2.1-7577d1",
  "/patterns/patterns.js?v=4.2.1-7577d1",
  "/gen/gen.js?v=4.2.1-7577d1",
  "/gen/clubs.js?v=4.2.1-7577d1",
  "/gen/ours/ours.js?v=4.2.1-7577d1",
  "/map/map.js?v=4.2.1-7577d1",
  "/names/names.js?v=4.2.1-7577d1",
  "/changes/changes.js?v=4.2.1-7577d1",
  "/request/request.js?v=4.2.1-7577d1",
  "/wish/wish.js?v=4.2.1-7577d1",
  "/rules/rules.js?v=4.2.1-7577d1",
  "/rules/engine.js?v=4.2.1-7577d1",
  "/shared.js?v=4.2.1-7577d1",
  "/style.css?v=4.2.1-7577d1",
  "/favicon.svg?v=4.2.1-7577d1",
  "/manifest.webmanifest",
  "/changelog.json",
  "/icons/icon-192.png?v=2",
  "/icons/icon-512.png?v=2",
  "/icons/apple-touch-icon.png?v=2",
  "/fonts/figtree-latin.woff2",
  "/fonts/unbounded-latin.woff2",
  "/fonts/ibm-plex-mono-500-latin.woff2",
  "/fonts/ibm-plex-mono-600-latin.woff2",
  "/data.json",
];
// Nothing from elsewhere is kept: videos, thumbnails and map tiles always go to the network, and so does the like API.
// The map (Leaflet) is not fetched ahead: it is kept once the Stats page has shown it.

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys() // also the old generator-only caches (fo-gen-...)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fo-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const own = url.origin === location.origin;
  if (own && url.pathname.startsWith("/api/")) return;

  // pages, data.json, the changelog and the list of GIFs: newest from the network, the last copy when offline
  if (own && (req.mode === "navigate" || ["/data.json", "/changelog.json", "/gifs/gifs.json"].includes(url.pathname))) {
    const key = url.pathname; // without ?query, so one copy per page
    ev.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(key, copy));
        }
        return res;
      }).catch(() => caches.match(key).then((hit) => hit || caches.match("/")))
    );
    return;
  }

  // scripts, styles, icons and fonts: cache first, and remember what we fetch
  if (!own) return;
  ev.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});

// Wish Tricks and new cards on Catch or Drop: a push has no content (see likes/webpush.py), so ask what the news is. Always show something: browsers insist.
self.addEventListener("push", (ev) => {
  ev.waitUntil(
    self.registration.pushManager.getSubscription()
      .then((sub) => fetch("/api/wishes/news", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub ? sub.endpoint : "" }),
      }))
      .then((r) => r.json())
      .catch(() => ({ news: [] }))
      .then((j) => {
        const news = j.news && j.news.length ? j.news : [{ key: "", title: "" }];
        return Promise.all(news.map((n) => n.cards ? self.registration.showNotification(
          "New cards on Catch or Drop!",
          { body: `${n.cards} patterns are waiting for you.`, icon: "/icons/icon-192.png?v=2", tag: "catch-cards", data: { url: "/catch/" } }
        ) : self.registration.showNotification(
          n.title ? `Your wish trick ${n.title} is online!` : "Your wish trick is online!",
          { body: "Tap to watch the video.", icon: "/icons/icon-192.png?v=2", tag: `wish-${n.key}`, data: { url: n.key ? `/wish/?open=${encodeURIComponent(n.key)}` : "/wish/" } }
        )));
      })
  );
});

self.addEventListener("notificationclick", (ev) => {
  ev.notification.close();
  ev.waitUntil(self.clients.openWindow(ev.notification.data.url));
});
