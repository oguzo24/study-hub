// Tool app pages (app/<id>/): one home-screen icon per study tool.
// On the launcher page (app/<id>/index.html) it opens the saved copy at once (app/<id>/tool.html, served by sw.js from the
// device copy) or downloads it first. Inside the tool (sw.js adds this script there) it checks for a newer version and shows
// a slim bar: "Update available · X MB · Update".
"use strict";
(() => {
  const id = (location.pathname.match(/\/app\/([\w-]+)\//) || [])[1]; if (!id || !window.HubDL) return;
  const D = HubDL, mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB";
  const launcher = document.getElementById("hubLauncher");

  async function swReady() {
    if (!("serviceWorker" in navigator)) return false;
    try { await navigator.serviceWorker.register(D.ROOT + "sw.js", { scope: D.ROOT }); await navigator.serviceWorker.ready; } catch (e) { return false; }
    for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
    return !!navigator.serviceWorker.controller;
  }

  if (launcher) {
    const msg = t => { launcher.querySelector("p").innerHTML = t; };
    const open = () => location.replace("tool.html" + (location.hash || (/[?&]go=continue\b/.test(location.search) ? "#continue" : "")));
    (async () => {
      if (!await swReady()) return msg("This browser cannot keep the tool on the device. Open it from the Study Hub instead.");
      if (await D.cachedSha(id)) return open();
      const hubLink = ` <a href="${D.ROOT}index.html">Open the Study Hub</a>`;
      if (!D.cfg() || !D.cfg().token) return msg("No GitHub key on this device yet." + hubLink + " and enter it, then come back.");
      if (!navigator.onLine) return msg("This tool is not on this device yet. Connect to the internet and open it again.");
      try {
        const h = D.hubState(), m = await D.manifest(h.repo), t = m.tools[id];
        if (!t) return msg("This tool is not in the list of tools." + hubLink);
        const e = await D.fetchTool(id, t, null, (n, all) => msg(`Downloading ${mb(n)}${all ? " of " + mb(all) : ""}…`), h.repo);
        D.saveLocal(id, e, m); open();
      } catch (e) { msg(e.message + hubLink); }
    })();
    return;
  }

  // ----- inside the tool: update bar -----
  // the tool page itself must name its app, or Chrome says "this app can't be installed" (the launcher hands over at once)
  if (!document.querySelector('link[rel="manifest"]')) document.head.appendChild(Object.assign(document.createElement("link"), { rel: "manifest", href: "manifest.webmanifest" }));
  async function checkUpdate() {
    if (!navigator.onLine || !D.cfg() || !D.cfg().token) return;
    const h = D.hubState(); let m;
    try { m = await D.manifest(h.repo); } catch (e) { return; }
    D.saveLocal(null, null, m);
    const t = m.tools[id], cs = await D.cachedSha(id); if (!t || !t.sha256 || !cs || cs === t.sha256) return;
    const l = (h.local[id] && h.local[id].sha256 === cs) ? h.local[id] : null;
    const bar = document.createElement("div"); bar.id = "hubAppBar";
    bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;align-items:center;gap:10px;padding:5px 10px;padding-top:max(5px,env(safe-area-inset-top));background:#1f3a5f;color:#fff;font:600 14px/1.3 system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)";
    const btn = "border:0;border-radius:6px;padding:6px 14px;font:inherit;cursor:pointer;";
    bar.innerHTML = `<span style="flex:1;min-width:0">Update available · ${mb(D.updateSize(t, l))}</span><button type="button" data-u style="${btn}background:#fff;color:#1f3a5f">Update</button><button type="button" data-x aria-label="Close" style="${btn}background:transparent;color:#fff;padding:6px 8px">×</button>`;
    document.body.appendChild(bar);
    const txt = bar.querySelector("span");
    bar.querySelector("[data-x]").onclick = () => bar.remove();
    bar.querySelector("[data-u]").onclick = async ev => {
      ev.target.disabled = true;
      try {
        const e = await D.fetchTool(id, t, l, (n, all) => { txt.textContent = `Downloading ${mb(n)}${all ? " of " + mb(all) : ""}…`; }, h.repo);
        D.saveLocal(id, e); txt.textContent = "Updated. Restarting…"; location.reload();
      } catch (e) { txt.textContent = e.message; ev.target.disabled = false; }
    };
  }
  if (document.readyState === "complete") setTimeout(checkUpdate, 500); else addEventListener("load", () => setTimeout(checkUpdate, 500));
  addEventListener("online", () => { if (!document.getElementById("hubAppBar")) checkUpdate(); });
})();
