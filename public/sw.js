// Shows the notices that arrive with useCord closed or out of sight. It stores nothing and doesn't touch what the page loads.
addEventListener('install', () => skipWaiting())
addEventListener('activate', (e) => e.waitUntil(clients.claim()))

addEventListener('push', (e) => {
  const { title, body, tag, channel, quiet = false } = e.data.json()
  // Always shown: Safari takes the permission away from whoever receives something and doesn't show it.
  e.waitUntil(registration.showNotification(title, {
    body, tag, renotify: !quiet, silent: quiet, icon: '/icons/192.png', badge: '/icons/badge.png', data: { channel },
  }))
})

addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { channel } = e.notification.data ?? {}
  e.waitUntil((async () => {
    const [page] = await clients.matchAll({ type: 'window' })
    if (!page) return clients.openWindow(channel ? '/?canal=' + channel : '/')
    if (channel) page.postMessage({ t: 'open', channel })
    await page.focus()
  })())
})
