// kooki's service worker (ARCHITECTURE §1): keeps the last pages seen so kooki opens without a
// connection, and shows the daily card's push. Never caches /api or another origin (the backend):
// pages are static and carry no one's data, which the browser reads from the backend after loading.
// Bumped when a file keeps its name but changes (the icons, the landing pictures): the old copies go.
const CACHE = "kooki-v2";
// The local dev server rebuilds chunks under the same names: nothing is cached there.
const DEV = self.location.hostname === "localhost";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// One copy per page: the address's query (?capture=1, ?from=push) doesn't make another.
const key = (request) => new URL(request.url).origin + new URL(request.url).pathname;

async function keep(request, response) {
  if (response.ok && response.type === "basic") await (await caches.open(CACHE)).put(key(request), response.clone());
  return response;
}

// Only a path of this site: "//other.example" or a full URL elsewhere becomes /start.
function ownPath(url) {
  if (typeof url !== "string") return "/start";
  const resolved = new URL(url, self.location.origin);
  return resolved.origin === self.location.origin ? resolved.pathname + resolved.search : "/start";
}

// Pages: the network first, so a deploy shows at once; offline, the last copy of that page, or of the
// capture screen.
async function page(request) {
  try {
    return await keep(request, await fetch(request));
  } catch (error) {
    const origin = self.location.origin;
    const cached = (await caches.match(key(request))) ?? (await caches.match(`${origin}/en/app`)) ?? (await caches.match(`${origin}/es/app`));
    if (cached) return cached;
    throw error;
  }
}

// Build files have a hash in their name and never change.
async function asset(request) {
  return (await caches.match(key(request))) ?? keep(request, await fetch(request));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (DEV || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(page(request));
  else if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) event.respondWith(asset(request));
});

// The daily card (POST /api/push/daily): the text only says it's ready; the day stays in the app.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "kooki";
  const url = ownPath(data.url);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "kooki-daily",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = ownPath(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      return open ? open.navigate(url).then((client) => (client ?? open).focus()) : self.clients.openWindow(url);
    }),
  );
});
