/* eslint-disable no-restricted-globals */
const BUILD_VERSION = 'vp-dac1bfa81bfb'
const BUILD_CACHE = `voidpet-guide-build-${BUILD_VERSION}`
const STATIC_CACHE = 'voidpet-guide-static-v1'

const SCOPE_URL = new URL('./', self.location.href)
const INDEX_URL = new URL('./index.html', SCOPE_URL).href
const SITE_CONFIG_URL = new URL('./site-config.json', SCOPE_URL).href

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(BUILD_CACHE)
      .then((cache) => cache.add(new Request(INDEX_URL, { cache: 'no-store' })))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('voidpet-guide-build-') && key !== BUILD_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(request, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function networkFirstHtml(request) {
  const cache = await caches.open(BUILD_CACHE)
  try {
    const fresh = await fetchWithTimeout(
      new Request(INDEX_URL, { cache: 'no-store' }),
      4500,
    )
    if (fresh && fresh.ok) {
      await cache.put(INDEX_URL, fresh.clone()).catch(() => {})
      return fresh
    }
  } catch {
    // Fall back to cached shell when offline or slow.
  }
  const cached = await cache.match(INDEX_URL)
  if (cached) return cached
  return fetch(request)
}

async function networkFirstSiteConfig(request) {
  const cache = await caches.open(STATIC_CACHE)
  try {
    const fresh = await fetchWithTimeout(
      new Request(SITE_CONFIG_URL, { cache: 'no-cache' }),
      3500,
    )
    if (fresh && fresh.ok) {
      await cache.put(SITE_CONFIG_URL, fresh.clone()).catch(() => {})
      return fresh
    }
  } catch {
    // Fall back to last cached site-config.json when offline or slow.
  }
  const cached = await cache.match(SITE_CONFIG_URL)
  if (cached) return cached
  return fetch(request)
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response && response.status === 200) {
    await cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  const scopePath = SCOPE_URL.pathname
  if (!url.pathname.startsWith(scopePath)) return

  const relPath = url.pathname.slice(scopePath.length)

  // Models are already cached explicitly by yolo-runtime.ts (voidpet-yolo-models-v2).
  if (relPath.startsWith('models/')) return

  if (relPath === 'site-config.json') {
    event.respondWith(networkFirstSiteConfig(request))
    return
  }

  if (
    request.mode === 'navigate' ||
    relPath === '' ||
    relPath === 'index.html'
  ) {
    event.respondWith(networkFirstHtml(request))
    return
  }

  if (relPath.startsWith('assets/')) {
    event.respondWith(cacheFirst(request, BUILD_CACHE))
    return
  }

  if (relPath.startsWith('game-assets/') || relPath.startsWith('ort/')) {
    event.respondWith(cacheFirst(request, STATIC_CACHE))
  }
})
