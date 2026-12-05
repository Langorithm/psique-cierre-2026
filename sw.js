// Copia local en el navegador, para que con mala conexión no haya que volver a bajar todo.
// - index.html y media/manifest.js: primero la red (para ver siempre la última versión),
//   pero si no responde en 4 s o no hay internet, la copia guardada.
// - imágenes, videos, música y tipografía: la copia guardada; si no está, se baja una vez y se guarda.
// - la página le pasa la lista completa de archivos y se bajan de a uno en segundo plano.
const CACHE = "psique-v2";
const FRESH = /\/(index\.html|manifest\.js)?$/;

self.addEventListener("install", () => self.skipWaiting());
// al cambiar CACHE (cuando se reemplaza algún archivo con el mismo nombre) se borra la copia vieja
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// misma clave con o sin "?r=…" (los reintentos de carga)
const key = url => { const u = new URL(url); if (u.origin === location.origin) u.search = ""; return u.href; };

async function fromCache(req) {
  const c = await caches.open(CACHE);
  return c.match(key(req.url));
}
async function fetchAndStore(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (r.ok && r.status === 200) (await caches.open(CACHE)).put(key(url), r.clone());
  return r;
}
// los videos se piden por partes (Range): se responde el pedazo desde el archivo completo guardado
// (Blob.slice no lee el archivo entero: sólo el pedazo, a medida que el video lo consume)
async function ranged(req, full) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") || "");
  if (!m) return full;
  const blob = await full.blob(), size = blob.size;
  const start = m[1] ? +m[1] : size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  return new Response(blob.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers: {
    "Content-Type": full.headers.get("Content-Type") || "video/mp4",
    "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const same = url.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !font) return;

  if (same && FRESH.test(url.pathname)) {
    e.respondWith((async () => {
      const net = fetchAndStore(req.url);
      const timeout = new Promise(res => setTimeout(res, 4000));
      try { const r = await Promise.race([net, timeout]); if (r && r.ok) return r; } catch (err) {}
      return (await fromCache(req)) || net;
    })());
    return;
  }

  e.respondWith((async () => {
    let r = await fromCache(req);
    if (!r) {
      // video todavía sin copia: directo de la red (la descarga en segundo plano lo va a guardar entero)
      if (req.headers.has("range")) return fetch(req);
      r = await fetchAndStore(req.url);
    }
    return req.headers.has("range") ? ranged(req, r) : r;
  })());
});

// lista de archivos de la presentación: se bajan los que falten, de a uno, sin apuro.
// Mientras se está viendo un video la descarga se pausa (y se corta la que estaba en curso),
// para que el video no tenga que compartir la conexión.
let queue = Promise.resolve(), paused = false, wake = null, ctl = null;
const resumed = () => paused ? new Promise(r => wake = r) : Promise.resolve();
async function store(url) {
  ctl = new AbortController();
  const r = await fetch(url, { cache: "no-store", signal: ctl.signal });
  if (r.ok && r.status === 200) await (await caches.open(CACHE)).put(key(url), r);
}
self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.type === "pause") { paused = true; if (ctl) ctl.abort(); return; }
  if (d.type === "resume") { paused = false; if (wake) { wake(); wake = null; } return; }
  if (d.type !== "precache") return;
  queue = queue.then(async () => {
    const c = await caches.open(CACHE);
    for (const u of d.urls) {
      const abs = key(new URL(u, self.registration.scope).href);
      for (let tries = 0; tries < 20; tries++) {
        await resumed();
        if (await c.match(abs)) break;
        try { await store(abs); break; } catch (err) { if (!paused) break; }   // cortada por una pausa: se reintenta después
      }
    }
  });
  e.waitUntil(queue);
});
