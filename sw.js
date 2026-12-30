// 英语能量站 V1.4.1 · 华为平板极速秒开缓存（Stale-While-Revalidate：本地 0.1 秒秒开 + 后台静默拉新版）
const CACHE_NAME = 'zuozuo-english-hub-v1-4-2-zuobao';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 彻底放行 .mp3，由浏览器和 CDN 原生处理 Range (206 Partial Content)，100% 兼容华为 Pad / 鸿蒙 / iOS
  if (url.pathname.includes('/audio/') || url.pathname.endsWith('.mp3')) {
    return;
  }

  // 带 ?v= 强制刷新链接走网络优先，方便家长手动立即拉取大版本更新
  if (url.searchParams.has('v')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => {
              c.put('./', copy.clone()).catch(() => {});
              c.put('./index.html', copy).catch(() => {});
            }).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html') || caches.match('./'))
    );
    return;
  }

  // 日常打开走 Stale-While-Revalidate：有本地缓存时 0.1 秒立刻渲染，同时后台静默更新缓存
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    )
  );
});
