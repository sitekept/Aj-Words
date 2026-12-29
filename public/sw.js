const CACHE_NAME = "aj-words-v6";
const SHELL = "/";
// How long a page request may stay without an answer before the installed app
// opens from what it has kept.
const NAVIGATION_TIMEOUT_MS = 4000;
const APP_SHELL = [
  "/manifest.webmanifest",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png"
];

// The page is only ever kept together with every script and style it loads.
// Kept alone, it opened on a dropped connection without its code and stayed on
// the loading screen — for good on an iPhone, whose browser remembers that a
// script failed and does not ask for it again.
const keepShell = async (response) => {
  const html = await response.clone().text();
  const files = [...new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [])];
  const cache = await caches.open(CACHE_NAME);
  const kept = await Promise.all(files.map((file) => cache.match(file)));
  await cache.addAll(files.filter((_, index) => !kept[index]));
  await cache.put(SHELL, response);
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => fetch(SHELL))
      .then((response) => {
        if (!response.ok) {
          throw new TypeError("The app shell could not be fetched");
        }

        return keepShell(response);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

const cacheFirst = async (request) => {
  const cached = await caches.match(request);

  if (cached) {
    return cached;
  }

  const response = await fetch(request);

  // Only cache a response that actually succeeded. Without this check a 404 or
  // a 502 served during a deploy was cached and then replayed to the user until
  // CACHE_NAME changed — `staleWhileRevalidate` below already guards the same
  // way. On a beta where installs land mid-deploy, that is a real way to strand
  // someone on a broken page.
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, response.clone());
  }

  return response;
};

const staleWhileRevalidate = async (request) => {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const fetched = fetch(request)
    .then((response) => {
      if (response.ok) {
        cache.put(request, response.clone());
      }

      return response;
    })
    .catch(() => undefined);

  if (cached) {
    return cached;
  }

  return fetched.then((response) => response || fetch(request));
};

// The server is refusing or failing, as opposed to answering « not found ».
const isServerTrouble = ({ status }) => status === 403 || status === 429 || status >= 500;

const openPage = async (network) => {
  const shell = await caches.match(SHELL);

  if (!shell) {
    return network;
  }

  let timer;
  const tooLong = new Promise((resolve) => {
    timer = setTimeout(() => resolve(shell), NAVIGATION_TIMEOUT_MS);
  });
  const answer = network.then(
    (response) => (isServerTrouble(response) ? shell : response),
    () => shell
  );

  return Promise.race([answer, tooLong]).finally(() => clearTimeout(timer));
};

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (url.pathname.startsWith("/_next/")) {
    return;
  }

  if (request.mode === "navigate") {
    const network = fetch(request);
    event.respondWith(openPage(network));
    event.waitUntil(
      network
        .then((response) =>
          // An error page must never be kept as the app shell, or every later
          // offline load would serve it.
          response.ok && url.pathname === SHELL ? keepShell(response.clone()) : undefined
        )
        // Offline, or a file of the new version did not come: the page already
        // kept, whose files are all here, stays the one to open.
        .catch(() => undefined)
    );
    return;
  }

  if (url.pathname.startsWith("/icons/") || url.pathname === "/apple-touch-icon.png") {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(cacheFirst(request));
  }
});
