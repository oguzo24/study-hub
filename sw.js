// Study Hub service worker: keeps the start page working offline and serves the downloaded tools at tool/<id>.html
"use strict";
const SHELL = "hub-shell-v1", TOOLS = "hub-tools";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => null)))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hub-shell-") && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  const base = new URL(self.registration.scope).pathname;
  if (!u.pathname.startsWith(base)) return;
  const rel = u.pathname.slice(base.length);
  if (/^tool\/[\w-]+\.html$/.test(rel)) {
    e.respondWith(caches.open(TOOLS).then(c => c.match(u.origin + u.pathname)).then(r => r || new Response(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Not downloaded</title><body style="font:16px system-ui;padding:24px">This tool is not on this device yet. <a href="../">Back to the Study Hub</a></body>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } })));
    return;
  }
  // start page: answer from the saved copy at once, fetch a fresh copy for next time
  e.respondWith(caches.open(SHELL).then(async c => {
    const key = rel === "" ? "./" : req;
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response("Offline", { status: 503 });
  }));
});
