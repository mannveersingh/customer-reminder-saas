// Service worker of the home screen app. It keeps only this site's own program files: the
// scripts and styles in /assets/, the icons, and the empty app page ("/", no data in it).
// NEVER kept: anything from the API or the database (orders, customers, payments), photos,
// login pages and shop pages. Those requests aren't touched here at all.
// The build fills in the two values below (vite.config.ts).
const VERSION = "__VERSION__";
const FILES = ["__FILES__"];

const CACHE = `app-${VERSION}`;
const SHELL = "/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([SHELL, ...FILES].map((url) => new Request(url, { cache: "no-cache" })))),
  );
  // No skipWaiting: the app shows "Naya version aa gaya" and the owner chooses when to refresh.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("app-") && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API, database, photos, payment, security check

  // The dashboard page: always the newest from the network. Offline: the empty app page, which
  // then says that there is no internet. It has no customer data in it.
  if (request.mode === "navigate") {
    if (/^\/dashboard(\/|$)/.test(url.pathname)) event.respondWith(fetch(request).catch(() => caches.match(SHELL, { cacheName: CACHE })));
    return;
  }

  // Files with a hash in their name never change, so a kept copy is always right.
  if (url.pathname.startsWith("/assets/") || FILES.includes(url.pathname)) {
    event.respondWith(caches.match(request, { cacheName: CACHE }).then((kept) => kept || fetchAndKeep(request, url)));
  }
});

async function fetchAndKeep(request, url) {
  const response = await fetch(request);
  // The host answers a missing file with the app page: never keep that as a script.
  const isPage = (response.headers.get("Content-Type") || "").includes("text/html");
  if (response.ok && !isPage && url.pathname.startsWith("/assets/")) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}
