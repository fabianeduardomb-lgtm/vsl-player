// Minimal service worker so the dashboard can be installed. Data always comes from the network.
const SHELL = "vsl-app-v1";
self.addEventListener("install", (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/app/", "/app/manifest.webmanifest", "/app/icon-192.png"]))));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/app/")) e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
