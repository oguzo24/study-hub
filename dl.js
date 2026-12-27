// Study Hub download logic, shared by the start page (index.html) and the tool app pages (app/<id>/): GitHub access with the
// key saved in this browser, and putting a tool together from the pieces listed in manifest.json (only missing pieces are downloaded).
"use strict";
(() => {
  const ROOT = new URL("./", document.currentScript.src).href;          // .../study-hub/
  const API = localStorage.getItem("studyHub.api") || "https://api.github.com";   // studyHub.api is only set by the local test
  const CFG_KEY = "studySync.config", HUB_KEY = "studyHub.v1", TOOLS = "hub-tools", TOOLS_REPO = "oguzo24/study-tools";
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const toolUrl = id => ROOT + "tool/" + id + ".html";
  const cfg = () => lsGet(CFG_KEY);
  const hubState = () => Object.assign({ repo: TOOLS_REPO, auto: true, manifest: null, local: {} }, lsGet(HUB_KEY) || {});
  // read-modify-write, so the start page and a tool app open at the same time do not undo each other
  const saveLocal = (id, entry, manifest) => { const h = hubState(); if (entry) h.local[id] = entry; if (manifest) h.manifest = manifest; try { localStorage.setItem(HUB_KEY, JSON.stringify(h)); } catch (e) { } return h; };

  async function gh(path, raw, repo) {
    const c = cfg(); if (!c || !c.token) throw new Error("No GitHub key on this device yet. Open the Study Hub and enter it.");
    const r = await fetch(API + path, { cache: "no-store", headers: { Authorization: "Bearer " + c.token, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
    if (r.status === 401) throw new Error("GitHub did not accept the key. Create a new one and enter it below.");
    if (r.status === 404) throw new Error("The key cannot see " + (repo || TOOLS_REPO) + ". Give the key access to that repository.");
    if (!r.ok) throw new Error("GitHub answered " + r.status + ".");
    return r;
  }
  const manifest = async repo => { const m = await (await gh(`/repos/${repo}/contents/manifest.json`, true, repo)).json(); if (!m || !m.tools) throw new Error("The tools repository has no list of tools yet."); return m; };
  async function sha256(buf) { const h = await crypto.subtle.digest("SHA-256", buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join(""); }
  async function cachedSha(id) {
    try { const r = await (await caches.open(TOOLS)).match(toolUrl(id)); if (!r) return null; return r.headers.get("X-Sha256") || await sha256(await r.arrayBuffer()); } catch (e) { return null; }
  }
  // bytes still to download for version t when the device has the pieces of l
  function updateSize(t, l) {
    if (!t.chunks || !l || !l.chunks) return t.size || 0;
    const have = new Set(l.chunks.map(c => c[0])); return t.chunks.reduce((a, [h, n]) => a + (have.has(h) ? 0 : n), 0);
  }
  async function readAll(r, prog, base) {
    const parts = [], rd = r.body.getReader(); let n = base || 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; prog(n); }
    return [new Blob(parts), n];
  }
  async function store(id, t, blob) {
    await (await caches.open(TOOLS)).put(toolUrl(id), new Response(blob, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Sha256": t.sha256 || "" } }));
    return { name: t.name, sha256: t.sha256, built: t.built, size: blob.size, chunks: t.chunks || null };
  }
  // download version t of tool id (l = what the device has now); progress(received, total). Returns the new hub.local entry.
  async function fetchTool(id, t, l, progress, repo) {
    repo = repo || TOOLS_REPO; const prog = progress || (() => { });
    if (t.chunks && t.chunks.length) try {          // pieces first: reuse every piece the saved copy already has
      const cache = await caches.open(TOOLS), have = new Map();
      if (l && l.chunks) { const r = await cache.match(toolUrl(id)); if (r) { const old = await r.arrayBuffer(); let o = 0; for (const [h, n] of l.chunks) { if (o + n <= old.byteLength && !have.has(h)) have.set(h, old.slice(o, o + n)); o += n; } } }
      const need = t.chunks.filter(([h]) => !have.has(h)), total = need.reduce((a, [, n]) => a + n, 0), got = new Map(); let n = 0;
      prog(0, total);
      for (const [h] of need) {
        if (got.has(h)) continue;
        const [b, m] = await readAll(await gh(`/repos/${repo}/contents/chunks/${h}.bin`, true, repo), x => prog(x, total), n); n = m;
        got.set(h, await b.arrayBuffer());
      }
      const blob = new Blob(t.chunks.map(([h]) => have.get(h) || got.get(h)), { type: "text/html" });
      if (!t.sha256 || await sha256(await blob.arrayBuffer()) === t.sha256) return await store(id, t, blob);
    } catch (e) { }
    // whole file
    prog(0, t.size || 0);
    let r;
    try { r = await gh(`/repos/${repo}/contents/${encodeURIComponent(t.file)}`, true, repo); }
    catch (e) { if (!t.blob) throw e; r = await gh(`/repos/${repo}/git/blobs/${t.blob}`, true, repo); }
    const [b] = await readAll(r, x => prog(x, t.size || 0));
    const blob = new Blob([b], { type: "text/html" });
    if (t.sha256 && await sha256(await blob.arrayBuffer()) !== t.sha256) throw new Error(t.name + ": the download was damaged. Try again.");
    return await store(id, t, blob);
  }
  window.HubDL = { ROOT, cfg, hubState, saveLocal, gh, manifest, sha256, cachedSha, updateSize, fetchTool, toolUrl };
})();
