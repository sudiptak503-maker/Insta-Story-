// =========================================================
// VIBELY V1.02 SERVICE WORKER (sw.js — Shell Cache v7 + Zero-Lag Video Range)
// - Network-First App Shell (index.html, style.css, app.js, vb-milestone-fix.js) with 7s timeout
// - In-Memory LRU Blob Cache (max 3 active videos) for <1ms HTTP 206 Range slicing
// - 1 MB Range Chunk Cap for smooth Android WebView playback & low RAM pressure
// - Protected Offline Videos cache (vibely-offline-videos-v1) — never evicted
// - Auto-Cached Streaming Videos (vibely-video-cache-v1)
// - Bounded Image/Avatar Cache (max 180 items) + Clean APK/API Bypass
// =========================================================

const SHELL_CACHE = 'vibely-shell-v7';
const VENDOR_CACHE = 'vibely-vendor-v1';
const MEDIA_CACHE = 'vibely-media-cache-v1';
const VIDEO_AUTO_CACHE = 'vibely-video-cache-v1';
const VIDEO_OFFLINE_CACHE = 'vibely-offline-videos-v1';

const KEEP_CACHES = new Set([
  SHELL_CACHE,
  VENDOR_CACHE,
  MEDIA_CACHE,
  VIDEO_AUTO_CACHE,
  VIDEO_OFFLINE_CACHE
]);

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './vb-milestone-fix.js'
];

const MAX_SW_AUTOCACHE_BYTES = 14 * 1024 * 1024; // 14 MB safety limit per auto-cached video
const MAX_MEDIA_CACHE_ITEMS = 180;               // Cap cached images/avatars to save phone storage
const SHELL_NET_TIMEOUT_MS = 7000;               // Fast fallback on stalled mobile networks
const MAX_RANGE_CHUNK_BYTES = 1048576;           // 1 MB max per 206 chunk for lag-free WebView streaming

// In-memory LRU cache (max 3 active videos) so HTTP 206 Range chunks slice in <1ms without disk thrashing
const activeVideoBlobLRU = new Map();
function getLRUBlob(key) {
  if (!activeVideoBlobLRU.has(key)) return null;
  const val = activeVideoBlobLRU.get(key);
  activeVideoBlobLRU.delete(key);
  activeVideoBlobLRU.set(key, val);
  return val;
}
function setLRUBlob(key, blob, contentType) {
  if (activeVideoBlobLRU.has(key)) activeVideoBlobLRU.delete(key);
  activeVideoBlobLRU.set(key, { blob, contentType });
  while (activeVideoBlobLRU.size > 3) {
    const oldest = activeVideoBlobLRU.keys().next().value;
    activeVideoBlobLRU.delete(oldest);
  }
}

function isVideoRequest(urlObj, request) {
  const href = urlObj.href;
  if (request.destination === 'video') return true;
  if (/workers\.dev\/v\//i.test(href)) return true;
  if (/res\.cloudinary\.com\/.+\/video\/upload\//i.test(href)) return true;
  if (/\.(mp4|webm|mov|m4v|3gp|mkv)(\?|$)/i.test(urlObj.pathname)) return true;
  return false;
}

function isVendorAsset(urlObj) {
  const h = urlObj.hostname;
  return (
    (h === 'www.gstatic.com' && urlObj.pathname.startsWith('/firebasejs/')) ||
    h === 'fonts.googleapis.com' ||
    h === 'fonts.gstatic.com' ||
    h === 'cdnjs.cloudflare.com'
  );
}

function isBypassRequest(urlObj, request) {
  if (request.method !== 'GET') return true;
  if (!urlObj.protocol.startsWith('http')) return true;
  const h = urlObj.hostname;
  const p = urlObj.pathname;

  // Never intercept service worker script itself, APK downloads, Firebase APIs, uploads, or ad SDK endpoints
  if (
    /\/sw\.js$/i.test(p) ||
    /\.apk(\?|$)/i.test(p) ||
    h.includes('github.com') ||
    h.includes('githubusercontent.com') ||
    h.includes('firestore.googleapis.com') ||
    h.includes('firebaseio.com') ||
    h.includes('firebasestorage.googleapis.com') ||
    h.includes('identitytoolkit.googleapis.com') ||
    h.includes('securetoken.googleapis.com') ||
    (h.includes('googleapis.com') && !p.includes('/css') && !p.includes('/fonts')) ||
    h.includes('startappservice.com') ||
    h.includes('startappexchange.com') ||
    h.includes('start.io') ||
    h === 'api.cloudinary.com' ||
    /generate_204/i.test(p) ||
    /\/upload(\/|$)/i.test(p) ||
    /\/list(\/|$)/i.test(p)
  ) {
    return true;
  }
  return false;
}

function stripHash(urlStr) {
  try {
    const u = new URL(urlStr);
    u.hash = '';
    return u.toString();
  } catch (e) {
    return String(urlStr || '').split('#')[0];
  }
}

function inferFallbackMime(urlStr) {
  if (/\.mp3(\?|$)/i.test(urlStr)) return 'audio/mpeg';
  if (/\.m4a(\?|$)/i.test(urlStr)) return 'audio/mp4';
  if (/\.ogg(\?|$)/i.test(urlStr)) return 'audio/ogg';
  if (/\.wav(\?|$)/i.test(urlStr)) return 'audio/wav';
  if (/\.webm(\?|$)/i.test(urlStr)) return 'video/webm';
  return 'video/mp4';
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('NETWORK_TIMEOUT'));
      }
    }, timeoutMs);

    fetch(request)
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

async function trimCache(cache, maxItems) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxItems) return;
    const excess = keys.length - maxItems;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch (e) {}
}

async function buildRangeResponse(cacheKey, cleanUrl, cachedResponse, rangeHeader, cacheSource) {
  let mem = getLRUBlob(cacheKey);
  if (!mem) {
    const blob = await cachedResponse.blob();
    const contentType = cachedResponse.headers.get('Content-Type') || blob.type || inferFallbackMime(cleanUrl);
    setLRUBlob(cacheKey, blob, contentType);
    mem = { blob, contentType };
  }
  const { blob, contentType } = mem;
  const total = blob.size;

  const match = /bytes=(\d*)-(\d*)/i.exec(rangeHeader || '');
  if (!match) {
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
        'X-Vibely-Cache': cacheSource
      }
    });
  }

  let start = match[1] === '' ? 0 : parseInt(match[1], 10);
  let end = match[2] === '' ? total - 1 : parseInt(match[2], 10);
  if (match[1] === '' && match[2] !== '') {
    const suffixLen = parseInt(match[2], 10);
    start = Math.max(0, total - suffixLen);
    end = total - 1;
  }

  if (isNaN(start) || isNaN(end) || start >= total || start > end || total === 0) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` }
    });
  }

  // Cap single range chunk to 1 MB for instant mobile playback & low RAM pressure
  end = Math.min(end, total - 1, start + MAX_RANGE_CHUNK_BYTES - 1);
  const sliced = blob.slice(start, end + 1, contentType);
  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(sliced.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Vibely-Cache': cacheSource
    }
  });
}

async function handleVideoFetch(request) {
  const cleanUrl = stripHash(request.url);
  const rangeHeader = request.headers.get('Range');

  // 1. User-saved offline videos (highest priority, never evicted)
  try {
    const offCache = await caches.open(VIDEO_OFFLINE_CACHE);
    const offHit = (await offCache.match(cleanUrl)) || (await offCache.match(request.url));
    if (offHit) {
      if (rangeHeader) return await buildRangeResponse('off:' + cleanUrl, cleanUrl, offHit, rangeHeader, 'offline-saved');
      return offHit;
    }
  } catch (e) {}

  // 2. Auto-cached streaming videos (instant local playback via RAM LRU)
  try {
    const autoCache = await caches.open(VIDEO_AUTO_CACHE);
    const autoHit = (await autoCache.match(cleanUrl)) || (await autoCache.match(request.url));
    if (autoHit) {
      if (rangeHeader) return await buildRangeResponse('auto:' + cleanUrl, cleanUrl, autoHit, rangeHeader, 'auto-cache');
      return autoHit;
    }
  } catch (e) {}

  // 3. Cache miss -> stream straight from network (do NOT stall range requests!)
  const netRes = await fetch(request);

  // If this was a full 200 non-range response, silently cache a copy for next time
  if (
    !rangeHeader &&
    netRes &&
    netRes.ok &&
    netRes.status === 200 &&
    netRes.type !== 'opaque'
  ) {
    const len = parseInt(netRes.headers.get('Content-Length') || '0', 10);
    if (!len || len <= MAX_SW_AUTOCACHE_BYTES) {
      const clone = netRes.clone();
      caches.open(VIDEO_AUTO_CACHE)
        .then(cache => cache.put(cleanUrl, clone))
        .catch(() => {});
    }
  }
  return netRes;
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(cache =>
      Promise.allSettled(APP_SHELL.map(url => cache.add(new Request(url, { cache: 'reload' }))))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => !KEEP_CACHES.has(k))
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  let urlObj;
  try {
    urlObj = new URL(req.url);
  } catch (e) {
    return;
  }

  if (isBypassRequest(urlObj, req)) return;

  // A. Videos & Media Streams (Telegram Cloudflare Worker & Cloudinary)
  if (isVideoRequest(urlObj, req)) {
    event.respondWith(
      handleVideoFetch(req).catch(() =>
        new Response('Video unavailable offline', { status: 503, statusText: 'Offline' })
      )
    );
    return;
  }

  // B. Same-origin app shell (index.html, style.css, app.js, vb-milestone-fix.js) -> Network-First (7s timeout) + Offline Cache fallback
  if (urlObj.origin === self.location.origin) {
    event.respondWith(
      fetchWithTimeout(req, SHELL_NET_TIMEOUT_MS)
        .then(res => {
          if (res && res.ok && res.status === 200) {
            const clone = res.clone();
            const cacheKey = urlObj.origin + urlObj.pathname;
            caches.open(SHELL_CACHE).then(c => c.put(cacheKey, clone)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const shell = await caches.open(SHELL_CACHE);
          const hit =
            (await shell.match(req, { ignoreSearch: true })) ||
            (await shell.match('./index.html', { ignoreSearch: true }));
          return hit || new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // C. Firebase ESM SDKs & Fonts/Icons -> Stale-While-Revalidate (so app can boot in Airplane Mode!)
  if (isVendorAsset(urlObj)) {
    event.respondWith(
      caches.open(VENDOR_CACHE).then(async cache => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req).then(res => {
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        }).catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 503 });
      })
    );
    return;
  }

  // D. Images / Avatars / Thumbnails -> Cache-First with bounded storage cap
  if (req.destination === 'image' || /res\.cloudinary\.com\/.+\/image\/upload\//i.test(urlObj.href)) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async cache => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(req, res.clone())
              .then(() => trimCache(cache, MAX_MEDIA_CACHE_ITEMS))
              .catch(() => {});
          }
          return res;
        } catch (e) {
          return new Response('', { status: 503 });
        }
      })
    );
  }
});
