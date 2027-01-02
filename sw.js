// Keeps the app working offline. Fetches fresh copies when online so a published update appears right away.
const CACHE = "nextaction-v2.0.0";
const FILES = [
  "./",
  "index.html",
  "styles.css",
  "manifest.webmanifest",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "src/main.js",
  "src/model.js",
  "src/store.js",
  "src/sync.js",
  "src/sync-core.js",
  "src/ui.js",
  "src/screens.js",
  "src/pages.js",
  "src/words.js",
  "src/modes.js",
  "src/first-step.js",
  "src/logs.js",
  "src/sort.js",
  "src/beginner.js",
  "src/ai.js",
  "src/device.js",
  "src/quotes.js",
  "src/unstick.js",
  "src/workflow.js",
  "src/mindmap.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // The welcome page has big files (videos, the Android app), so leave it to the browser.
  if (url.pathname.startsWith(new URL("welcome/", self.registration.scope).pathname)) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});
