/* Роздає застосунок із памʼяті телефона, тому він відкривається й без інтернету.
   Коли на сайт викладено нову версію, тихо завантажує її; вона зʼявиться під час наступного відкриття.
   Фото й PDF бере зі сховища записів. Нічого з записів у мережу не йде. */
'use strict';
const V = 'zvuk-1.3-7bd0e6a248';
const FILES = ["./", "app.js", "fonts/fira-400-cyrillic.woff2", "fonts/fira-400-latin.woff2", "fonts/fira-600-cyrillic.woff2", "fonts/fira-600-latin.woff2", "fonts/fira-xc-800-cyrillic.woff2", "fonts/fira-xc-800-latin.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "lib/htm-preact.js", "lib/pdf.min.js", "lib/pdf.worker.min.js", "manifest.webmanifest", "plot.js", "standalone.js", "style.css", "web.css", "web.js"];
self.addEventListener('install', e => e.waitUntil(
  caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('zvuk-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const file = id => new Promise((ok, no) => {
  const r = indexedDB.open('zvukotseh', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const d = r.result, q = d.transaction('files').objectStore('files').get(id); q.onsuccess = () => { ok(q.result); d.close(); }; q.onerror = () => { no(q.error); d.close(); }; };
});
/* Тип за вмістом; невідоме браузеру не віддаємо */
const type = b => {
  const s = String.fromCharCode(...new Uint8Array(b, 0, Math.min(12, b.byteLength)));
  return s.startsWith('\xff\xd8') ? 'image/jpeg' : s.startsWith('\x89PNG') ? 'image/png' : s.startsWith('GIF8') ? 'image/gif'
    : s.startsWith('RIFF') && s.endsWith('WEBP') ? 'image/webp' : s.startsWith('%PDF') ? 'application/pdf' : '';
};
const none = () => new Response('', {status: 404});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), home = new URL(self.registration.scope).pathname, id = /^\/_blob\/([0-9a-f]{32})$/.exec(u.pathname)?.[1];
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (id) { e.respondWith(file(id).then(b => b && type(b) ? new Response(b, {headers: {'Content-Type': type(b), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'}}) : none(), none)); return; }
  if (!u.pathname.startsWith(home)) return;
  const path = e.request.mode === 'navigate' ? home : u.pathname;
  e.respondWith(caches.open(V).then(c => c.match(path)).then(r => r || fetch(e.request)));
});
