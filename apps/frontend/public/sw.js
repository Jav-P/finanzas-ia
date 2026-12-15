// Service worker: lo minimo para poder instalar la app y recibir avisos
// (Web Push) con la app cerrada. No guarda nada en cache a proposito:
// los montos siempre se piden al servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch {
    datos = { titulo: 'Finanzas en pareja', cuerpo: event.data ? event.data.text() : '' };
  }
  const opciones = {
    body: datos.cuerpo || '',
    icon: '/icon-192.png',
    badge: '/favicon.png',
    tag: datos.tag || undefined,
    renotify: !!datos.tag,
    data: { url: datos.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(datos.titulo || 'Finanzas en pareja', opciones));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const ventana of ventanas) {
        if (ventana.url.startsWith(self.location.origin) && 'focus' in ventana) {
          ventana.navigate(destino);
          return ventana.focus();
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
