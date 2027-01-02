// 佐宝的皮卡丘英语能量站 V1.5 · 华为平板极速秒开 Service Worker（SWR + 永不返回 undefined 崩溃保护 + 放行 .mp3 Range 206）
// 1. 平时打开：本地缓存 0.1 秒秒开 + 后台静默拉取新版
// 2. 主动刷新 / ?refresh= / ?v=：优先等网络（有缓存时 8 秒兜底，无缓存时不截断），绝不因超时白屏
// 3. .mp3 彻底放行由浏览器与 CDN 原生处理 HTTP Range (206)，100% 兼容华为 Pad / 鸿蒙 / iOS
const CACHE_NAME = 'zuobao-pikachu-fast-1798890517494';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg'
];

const OPTIONAL_ASSETS = [
  './icon-192.png',
  './icon-512.png'
];

async function cacheAssetSafely(cache, url) {
  try {
    const req = new Request(url, { cache: 'reload' });
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) {
      await cache.put(url, res.clone());
    }
  } catch (e) {}
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(CORE_ASSETS.map((url) => cacheAssetSafely(cache, url)));
      Promise.all(OPTIONAL_ASSETS.map((url) => cacheAssetSafely(cache, url))).catch(() => {});
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function fetchAndCacheIndex(cache) {
  try {
    const res = await fetch(new Request('./index.html', { cache: 'no-cache' }));
    if (res && res.ok && res.status === 200) {
      await cache.put('./index.html', res.clone());
      await cache.put('./', res.clone());
      return res;
    }
  } catch (e) {}
  return null;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // 彻底放行 .mp3，由浏览器和 CDN 原生处理 HTTP Range (206)，保持华为平板中英双语秒播
  if (url.pathname.includes('/audio/') || url.pathname.endsWith('.mp3')) {
    return;
  }

  // 页面导航请求（含带 ?refresh= / ?v= 参数）
  if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html')) {
    const isManualReload = event.request.cache === 'reload' || url.searchParams.has('refresh') || url.searchParams.has('v');
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match('./index.html')) || (await cache.match('./'));

        if (isManualReload) {
          if (cached) {
            const fresh = await Promise.race([
              fetchAndCacheIndex(cache),
              new Promise((resolve) => setTimeout(() => resolve(null), 8000))
            ]);
            return fresh || cached;
          }
          const fresh = await fetchAndCacheIndex(cache);
          return fresh || fetch(event.request);
        }

        if (cached) {
          const networkUpdate = fetchAndCacheIndex(cache);
          event.waitUntil(networkUpdate);
          return cached;
        }
        const fresh = await fetchAndCacheIndex(cache);
        return fresh || fetch(event.request);
      })()
    );
    return;
  }

  // 其余轻量静态文件：缓存秒开 + 后台静默更新，永不返回 undefined
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request, { ignoreSearch: true });
      const networkUpdate = fetch(event.request)
        .then((res) => {
          if (res && res.ok && res.status === 200) {
            cache.put(event.request, res.clone());
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }
      const fresh = await networkUpdate;
      return fresh || fetch(event.request);
    })()
  );
});
