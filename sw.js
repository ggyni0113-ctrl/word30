// 인터넷이 없어도 열리게 파일을 보관한다. 인터넷이 있으면 항상 새 파일을 먼저 받는다.
const CACHE = "word30-3";
const FILES = ["./", "index.html", "style.css", "app.js", "core.js", "sync.js", "words.txt", "levels.txt", "grade.js", "gahee.txt", "synonyms.txt", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); });
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE && k.startsWith("word30")) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), old = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) e.waitUntil(cache.put(e.request, r.clone())); return r; });
    if (!old) return net;
    // 신호가 약하면 3초만 기다리고 보관한 파일을 쓴다
    return Promise.race([net.then(r => (r.ok ? r : old)).catch(() => old), new Promise(r => setTimeout(() => r(old), 3000))]);
  })());
});
