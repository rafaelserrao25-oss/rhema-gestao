// Guarda só a "casca" do aplicativo. Dados e documentos da Rhema nunca ficam em cache.
const VERSAO = "rhema-2";
const CASCA = ["./", "index.html", "app.css", "app.js", "config.js", "manifest.webmanifest", "icones/logo.png", "icones/icone-180.png", "icones/icone-192.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const URLS = new Set(CASCA.map((p) => new URL(p, self.registration.scope).href));
self.addEventListener("fetch", (e) => {
  const limpa = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== "GET" || !URLS.has(limpa)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(limpa, copia)); }
    return r;
  }).catch(() => caches.match(limpa)));
});
