// Study Hub service worker: start page and app pages network-first (2.5 s, then the saved copy), downloaded tools from the device copy
// at tool/<id>.html (start page) and app/<id>/tool.html (the tool's own home-screen app; the update-bar script is added there).
"use strict";
const SHELL = "hub-shell-v2", TOOLS = "hub-tools", WAIT = 2500;
const FILES = ["./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./dl.js", "./app.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => null)))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hub-shell-") && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const html = { "Content-Type": "text/html; charset=utf-8" };
self.addEventListener("fetch", e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  const base = new URL(self.registration.scope).pathname;
  if (!u.pathname.startsWith(base)) return;
  const rel = u.pathname.slice(base.length);
  let m = rel.match(/^tool\/([\w-]+)\.html$/), app = false;
  if (!m) { m = rel.match(/^app\/([\w-]+)\/tool\.html$/); app = !!m; }
  if (m) {
    e.respondWith(caches.open(TOOLS).then(c => c.match(u.origin + base + "tool/" + m[1] + ".html")).then(async r => {
      if (!r) return app ? Response.redirect(u.origin + base + "app/" + m[1] + "/", 302) : new Response(
        `<!doctype html><meta name="viewport" content="width=device-width"><title>Not downloaded</title><body style="font:16px system-ui;padding:24px">This tool is not on this device yet. <a href="../index.html">Back to the Study Hub</a></body>`,
        { status: 404, headers: html });
      if (!app) return r;
      // after </html> the parser still runs these scripts, so the tool file is not read or changed
      const extra = `\n<script src="../../dl.js"></script><script src="../../app.js"></script>\n`;
      return new Response(new Blob([await r.blob(), extra]), { headers: { ...html, "X-Sha256": r.headers.get("X-Sha256") || "" } });
    }));
    return;
  }
  // start page, app pages and their files: fresh from the network if it answers within 2.5 s, else the saved copy
  const key = u.origin + base + (rel === "" || rel.endsWith("/") ? rel + "index.html" : rel);
  e.respondWith(caches.open(SHELL).then(async c => {
    const net = fetch(u.href, { cache: "no-cache" }).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
    const quick = await Promise.race([net, new Promise(r => setTimeout(() => r("slow"), WAIT))]);
    if (quick && quick !== "slow" && quick.ok) return quick;
    const hit = await c.match(key);
    if (hit) { if (quick === "slow") e.waitUntil(net); return hit; }
    return (quick !== "slow" && quick) || (await net) || new Response("Offline", { status: 503 });
  }));
});
