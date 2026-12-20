self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Man Ak Bae ❤️', body: 'Nouvelle notification de ton Bae !' };
  try {
    if (event.data) payload = event.data.json();
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  const data = payload.data || {};

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Man Ak Bae ❤️', {
      body: payload.body || '',
      icon: '/apple-touch-icon.png',
      badge: '/apple-touch-icon.png',
      vibrate: [200, 100, 200],
      tag: `man-ak-bae-${data.type || 'message'}`,
      renotify: true,
      data,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url === '/chat' ? '/chat' : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const client = clients.find((c) => 'focus' in c);
      if (!client) return self.clients.openWindow(url);
      return client.focus().then((c) => c.navigate?.(url).catch(() => c));
    })
  );
});
