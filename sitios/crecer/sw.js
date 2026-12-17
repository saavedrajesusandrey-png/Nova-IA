/* Crece — service worker: funciona sin internet una vez abierto */
const CACHE = "crece-v1";
const BASES = ["./", "./index.html", "./styles.css", "./app.js", "./manifest.json", "./icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(BASES.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // solo nuestra carpeta y solo GET (nada de la API del servidor)
  if (e.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL("./", self.location.href).pathname)) return;
  if (url.pathname.includes("/api/")) return;

  // red primero, copia de respaldo sin conexión (stale-while-revalidate)
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copia = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copia)).catch(() => {});
        return res;
      })
      .catch(() =>
        caches.match(e.request).then(hit => hit || caches.match("./index.html"))
      )
  );
});
