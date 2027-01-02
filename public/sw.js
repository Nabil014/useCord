// Shows the notices that arrive with useCord closed or out of sight. It stores nothing and doesn't touch what the page loads.
addEventListener('install', () => skipWaiting())
addEventListener('activate', (e) => e.waitUntil(clients.claim()))

addEventListener('push', (e) => {
  const { title, body, tag, channel, path } = e.data.json()
  // Always shown: Safari takes the permission away from whoever receives something and doesn't show it.
  e.waitUntil(registration.showNotification(title, {
    body, tag, renotify: true, icon: '/icons/192.png', badge: '/icons/badge.png', data: { channel, path },
  }))
})

addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { channel, path } = e.notification.data ?? {}
  e.waitUntil((async () => {
    const [page] = await clients.matchAll({ type: 'window' })
    if (!page) return clients.openWindow(channel ? '/?canal=' + channel : path ?? '/')
    if (channel || path) page.postMessage({ t: 'open', channel, path })
    await page.focus()
  })())
})
