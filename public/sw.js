const CACHE = 'paper-shell-v5'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']

// Cache each file on its own so one failed request cannot empty the whole
// offline cache. Each file is retried once.
async function precache() {
  const cache = await caches.open(CACHE)
  await Promise.all(
    SHELL.map(async (url) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await fetch(url, { cache: 'reload' })
          if (response.ok) {
            await cache.put(url, response)
            return
          }
        } catch {
          // Try again.
        }
      }
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precache()
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        // Cache the clean 200 response for '/'. '/index.html' is a redirect,
        // and Safari rejects a cached redirect for offline page loads.
        const cached = await cache.match('/')
        if (cached && !cached.redirected) return cached
        try {
          const response = await fetch(request)
          if (response.ok && !response.redirected) {
            const copy = response.clone()
            await cache.put('/', copy).catch(() => {})
          }
          return response
        } catch {
          return new Response(
            '<!doctype html><html><body><h1>Offline</h1><p>Open Paper once while online to load it.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          )
        }
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) {
        const copy = response.clone()
        await cache.put(request, copy).catch(() => {})
      }
      return response
    })(),
  )
})
