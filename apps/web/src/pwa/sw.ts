import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import {
  alRecibirPush,
  alTocarNotificacion,
  type ClientesTrabajador,
  type EventoClicNotificacion,
  type EventoPush,
  type RegistroTrabajador,
} from './notificacionesSw';
import { RUTAS_FUERA_DEL_TRABAJADOR } from './rutasTrabajador';

interface AmbitoTrabajador {
  __WB_MANIFEST: (PrecacheEntry | string)[];
  registration: RegistroTrabajador;
  clients: ClientesTrabajador;
  skipWaiting(): Promise<void>;
  addEventListener(tipo: 'push', manejador: (evento: EventoPush) => void): void;
  addEventListener(
    tipo: 'notificationclick',
    manejador: (evento: EventoClicNotificacion) => void,
  ): void;
}

declare let self: AmbitoTrabajador;

void self.skipWaiting();
clientsClaim();
if (!import.meta.env.DEV) {
  precacheAndRoute(self.__WB_MANIFEST);
  cleanupOutdatedCaches();
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), {
      denylist: RUTAS_FUERA_DEL_TRABAJADOR,
    }),
  );
}

self.addEventListener('push', function (evento) {
  alRecibirPush(self.registration, evento);
});

self.addEventListener('notificationclick', function (evento) {
  alTocarNotificacion(self.clients, evento);
});
