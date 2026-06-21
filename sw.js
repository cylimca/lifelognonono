// sw.js — Service Worker（修复优化版）
const CACHE_NAME = 'life-tracker-v2';
const urlsToCache = [
    '/',
    '/index.html',
    '/style.css',
    '/app.js',
    '/manifest.json',
];

// ==========================================
// install：逐个缓存，失败不影响其他
// ==========================================
self.addEventListener('install', (event) => {
    event.waitUntil(
        Promise.allSettled(
            urlsToCache.map((url) =>
                caches.open(CACHE_NAME).then((cache) =>
                    cache
                        .add(url)
                        .catch((err) => {
                            console.warn(`[SW] 缓存失败: ${url}`, err);
                        })
                )
            )
        ).then(() => {
            // 立即激活新 SW，不等待旧页面关闭
            return self.skipWaiting();
        })
    );
});

// ==========================================
// activate：清理旧缓存
// ==========================================
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) =>
            Promise.allSettled(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            )
        ).then(() => {
            // 立即接管所有页面
            return self.clients.claim();
        })
    );
});

// ==========================================
// fetch：缓存优先，网络兜底
// ==========================================
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // 只缓存同源 GET 请求
    if (request.method !== 'GET' || url.origin !== location.origin) {
        return;
    }

    // 跳过 chrome-extension 等非 HTTP 请求
    if (!url.protocol.startsWith('http')) {
        return;
    }

    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            // 命中缓存 → 直接返回
            if (cachedResponse) {
                // 异步后台更新缓存（stale-while-revalidate）
                fetchAndCache(request);
                return cachedResponse;
            }

            // 未命中 → 网络请求，失败则返回离线兜底
            return fetch(request)
                .then((networkResponse) => {
                    // 成功响应 → 存入缓存
                    if (networkResponse && networkResponse.status === 200) {
                        const cloned = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(request, cloned);
                        });
                    }
                    return networkResponse;
                })
                .catch(() => {
                    // 网络请求失败，且无缓存 → 尝试返回离线页面
                    if (request.destination === 'document') {
                        return caches.match('/index.html');
                    }
                    return new Response('离线', { status: 503 });
                });
        })
    );
});

// 后台异步更新缓存（不阻塞主流程）
function fetchAndCache(request) {
    fetch(request)
        .then((response) => {
            if (response && response.status === 200) {
                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(request, response);
                });
            }
        })
        .catch(() => {});
}
