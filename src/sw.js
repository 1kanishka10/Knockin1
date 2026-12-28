import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

// Activate updated service worker immediately for mobile PWA freshness.
self.skipWaiting()
clientsClaim()

// Workbox injectManifest placeholder — replaced at build time with precache manifest.
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Push notification listener stub (real payload handling & click routing added later).
self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = { title: 'GateVaani', body: 'New gate entry notification.' }
  try {
    payload = { ...payload, ...event.data.json() }
  } catch {
    payload.body = event.data.text()
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      data: payload.data || {},
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = event.notification.data?.url || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      return self.clients.openWindow(targetUrl)
    }),
  )
})
