/* PetForge offline shell. Copyright (c) A.R.J. All rights reserved. */
"use strict";
const CACHE = "petforge-v10";
const CORE = ["./", "index.html", "arj-home.webp", "arj-donate.webp", "style.css", "core.js", "guide.js", "app.js",
  "locale-en.js", "manifest.webmanifest"];
const OPTIONAL = ["icon.svg", "icon-192.png", "icon-512.png",
  "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(CORE);
    /* A missing optional icon must not abort the whole offline install. */
    await Promise.allSettled(OPTIONAL.map((u) => c.add(u)));
  }).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const isCode = event.request.mode === "navigate" ||
    /\.(?:html|js|css|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
  if (isCode) {
    // Network-first for code so an update never mixes old and new files;
    // the cache is the offline fallback.
    event.respondWith(fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request, { ignoreSearch: true })
      .then((cached) => cached || caches.match("index.html"))));
    return;
  }
  event.respondWith(caches.match(event.request, { ignoreSearch: true })
    .then((cached) => cached || fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
      }
      return response;
    })));
});
