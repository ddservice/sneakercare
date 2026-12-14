/*
 * DD Care Studio — Lightweight, Finance-Safe Service Worker
 *
 * Security & data-integrity contract:
 *   1. NEVER cache authenticated HTML pages, API responses, POST/Server Actions,
 *      or cross-origin Supabase requests (prevents stale balances / tenant leakage).
 *   2. Cache ONLY hashed Next.js static assets (/_next/static/*), PWA icons, and /offline.html.
 *   3. Navigation requests are always Network-First with graceful fallback to /offline.html.
 */
const CACHE_NAME = "ddcare-static-v1";
const PRECACHE_URLS = ["/offline.html", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: always network-first, fall back to /offline.html on network failure
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match("/offline.html");
        return cached || Response.error();
      })
    );
    return;
  }

  // Immutable hashed static assets & brand icons only
  const isImmutableAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/icon-512.png" ||
    url.pathname === "/offline.html";

  if (!isImmutableAsset) return;

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});
