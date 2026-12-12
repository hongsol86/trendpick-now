// 홈 화면 앱용 서비스 워커.
// - 화면 파일(html·css·js·아이콘): 캐시를 먼저 보여주고 뒤에서 새 버전으로 갈아끼운다.
// - 순위 데이터(data/*.json): 항상 네트워크 먼저, 끊겼을 때만 마지막으로 받은 데이터를 보여준다.
// - 광고·외부 주소는 건드리지 않는다.
const CACHE = 'killi-v31';
const SHELL = ['./', 'index.html', 'item.html', 'channel.html', 'style.css', 'app.js', 'item.js', 'channel.js', 'common.js', 'i18n.js', 'pwa.js', 'seen.js', 'ads.js', 'analytics.js', 'config.js', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) {
    e.respondWith(
      fetch(e.request)
        .then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); return r; })
        .catch(() => caches.match(url.pathname)),
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => {
      const net = fetch(e.request).then((r) => { if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; }).catch(() => hit);
      return hit || net;
    }),
  );
});
