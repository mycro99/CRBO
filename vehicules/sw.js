const root = new URL('../', self.registration.scope);
const fleet = new URL('vehicules/vehicules.html', root);

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (data?.type !== 'vehicle') return;
  event.waitUntil(self.registration.showNotification('CRBO — Véhicules', {
    body: 'Le suivi du parc a été mis à jour.',
    icon: new URL('icons/icon-192.png', root).href,
    badge: new URL('icons/notification-badge-ambulance.png', root).href,
    tag: data.tag,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = clients.find(client => {
      const url = new URL(client.url);
      return url.origin === fleet.origin && url.pathname === fleet.pathname;
    });
    if (target) return target.focus();
    return self.clients.openWindow(fleet.href);
  })());
});
