/* Safe-Focus : 출장안전 뚝딱! — 서비스 워커
 *
 * 원칙
 *  - 화면(HTML/CSS/서식)은 절대 가공하지 않는다. 네트워크 응답을 그대로 넘긴다.
 *  - 문서(index.html)는 네트워크 우선(network-first). 오프라인일 때만 캐시 사본.
 *  - schedule.enc.json(주간 일정)은 손대지 않고 그대로 네트워크로 보낸다.
 *    → 캐시에 남아 월요일 자동 갱신이 가려지는 일이 없다.
 *  - 아이콘·manifest 같은 정적 자산만 캐시 우선 + 뒤에서 조용히 갱신.
 */
const VERSION = 'sf-pwa-v3';
const SHELL = VERSION + '-shell';

const PRECACHE = [
  './',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(PRECACHE.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('sf-pwa-') && k !== SHELL)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

const NETWORK_ONLY = /\/schedule\.enc\.json$/;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;       // 폰트 CDN 등 외부 자원은 브라우저에 맡김
  if (url.pathname.startsWith('/api/')) return;          // 다른 사이트 경로는 건드리지 않음
  if (NETWORK_ONLY.test(url.pathname)) return;           // 주간 일정은 항상 네트워크(no-store)

  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(networkFirst(req));
    return;
  }
  event.respondWith(cacheFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req.url, { cache: 'no-store', credentials: 'same-origin' });
    if (res && res.ok) cache.put('./', res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = (await cache.match('./')) || (await cache.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    return new Response('오프라인 상태예요. 인터넷에 연결한 뒤 다시 열어 주세요.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) {
    fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    }).catch(() => {});
    return hit;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}
