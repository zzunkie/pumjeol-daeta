// 지하 매장처럼 연결이 끊기는 곳에서도 열리게, 받은 화면과 목록을 휴대폰에 남겨 둔다.
// 연결이 있으면 늘 새로 받고, 3초 안에 안 오면 남겨 둔 것을 보여 준다.
const CACHE = 'daeta';
const CORE = ['./', 'list/', 'ask/', 'reply/', 'offline.html', 'names.json', 'style.css', 'fonts/fonts.css', 'fonts/board.woff2', 'app.js', 'base.js', 'call.js', 'list.js', 'share.mjs', 'packs.mjs', 'hear.mjs', 'find.mjs'];
const SLOW = 3000;

self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function fresh(request) {
  const response = await fetch(request);
  if (response.ok) {
    const url = new URL(request.url);
    url.search = ''; // 물어보기 링크마다 따로 쌓이지 않게 주소 뒤쪽은 떼고 남긴다.
    const cache = await caches.open(CACHE);
    await cache.put(url.href, response.clone());
  }
  return response;
}

async function answer(request) {
  const coming = fresh(request);
  coming.catch(() => {});
  const old = await caches.match(request, { ignoreSearch: true });
  try {
    return await (old ? Promise.race([coming, new Promise((_, fail) => setTimeout(fail, SLOW))]) : coming);
  } catch {
    return old ?? (request.mode === 'navigate' ? caches.match('offline.html') : Response.error());
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin || /\/og\//.test(request.url)) return;
  event.respondWith(answer(request));
});
