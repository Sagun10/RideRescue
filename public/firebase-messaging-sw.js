/* RideRescue Firebase Cloud Messaging Background Service Worker
 *
 * IMPORTANT:
 * - Browser Web Push notifications require configuring VITE_FIREBASE_VAPID_KEY
 *   and injecting your public Firebase web config at build/deploy time.
 * - Unlike native Android background services (Foreground Service + WorkManager),
 *   browser PWAs have OS limits when closed or suspended (especially on iOS Safari).
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'RideRescue Alert', body: event.data?.text() || 'Emergency status update.' } };
  }

  const notification = payload.notification || {};
  const data = payload.data || {};
  const isFalseAlarm = data.status === 'CANCELLED_FALSE_ALARM';

  const title =
    notification.title ||
    (isFalseAlarm ? 'FALSE ALARM — Rider Safe' : 'RideRescue Emergency Alert');
  const body =
    notification.body ||
    (isFalseAlarm
      ? 'FALSE ALARM – The rider has confirmed that they are safe. Please disregard the previous emergency notification.'
      : 'Open RideRescue immediately to view GPS coordinates and incident status.');

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.idempotencyKey || data.incidentId || 'riderescue-alert',
    renotify: true,
    requireInteraction: !isFalseAlarm,
    data: {
      url: data.mapsUrl || '/',
      incidentId: data.incidentId || null,
      status: data.status || 'CONFIRMED_EMERGENCY',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
