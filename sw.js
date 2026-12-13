/* sw.js — 鍵盤闖關 Service Worker
 * BUILD_VERSION 由 CI 在部署時蓋章（.github/stamp_version.py），每次部署 sw.js 的位元組都不同，瀏覽器才會偵測到新版。
 * 原則：install 不 skipWaiting（上課彈到一半不被換頁）；使用者按「重新整理載入」才換手。 */
const BUILD_VERSION = '__BUILD_VERSION__';
const PREFIX = 'kbgame-';            // github.io 同網域有很多專案，只管自己的快取
const CACHE = PREFIX + BUILD_VERSION;
const V = '?v=' + BUILD_VERSION;
const PRECACHE = [
  './', 'index.html',
  'css/style.css' + V,
  'js/tmd-lite.js' + V, 'js/levels.js' + V, 'js/audio.js' + V, 'js/composer-core.js' + V,
  'js/app.js' + V, 'js/composer.js' + V, 'js/pwa.js' + V,
  'favicon.svg' + V, 'apple-touch-icon.png' + V, 'manifest.webmanifest' + V,
  'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) =>
    Promise.allSettled(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'GET_VERSION' && e.source) e.source.postMessage({ type: 'VERSION', version: BUILD_VERSION });
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url; try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) { e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req))); return; }

  // 頁面：網路優先（繞過 GitHub Pages 10 分鐘快取），離線才用留存
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); return res;
    }).catch(() => caches.match('index.html', { ignoreSearch: true }).then((r) => r || caches.match('./'))));
    return;
  }
  // 其他同源檔案：網址帶版本號，有快取直接用，沒有就抓、存起來
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res && res.status === 200 && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }))));
});
