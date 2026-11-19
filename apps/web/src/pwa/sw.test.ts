import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { quedaFueraDelTrabajador, RUTAS_FUERA_DEL_TRABAJADOR } from './rutasTrabajador';

vi.mock('workbox-core', function () {
  return { clientsClaim: vi.fn() };
});

vi.mock('workbox-precaching', function () {
  return {
    cleanupOutdatedCaches: vi.fn(),
    createHandlerBoundToURL: vi.fn().mockReturnValue('manejador-index'),
    precacheAndRoute: vi.fn(),
  };
});

vi.mock('workbox-routing', function () {
  return {
    NavigationRoute: vi.fn(function (
      this: { manejador: unknown; opciones: unknown },
      manejador: unknown,
      opciones: unknown,
    ) {
      this.manejador = manejador;
      this.opciones = opciones;
    }),
    registerRoute: vi.fn(),
  };
});

const MANIFIESTO = [{ url: 'index.html', revision: 'abc' }];
const PROPIEDADES = ['skipWaiting', 'registration', 'clients', '__WB_MANIFEST'];

async function cargarTrabajador(desarrollo: boolean) {
  vi.stubEnv('DEV', desarrollo);
  vi.resetModules();
  const ambito = globalThis as unknown as Record<string, unknown>;
  ambito.skipWaiting = vi.fn().mockResolvedValue(undefined);
  ambito.registration = {};
  ambito.clients = {};
  ambito.__WB_MANIFEST = MANIFIESTO;
  const escuchar = vi.spyOn(globalThis, 'addEventListener');
  await import('./sw');
  return {
    eventos: escuchar.mock.calls.map(function ([tipo]) {
      return tipo;
    }),
    skipWaiting: ambito.skipWaiting,
  };
}

describe('service worker', function () {
  beforeEach(function () {
    vi.clearAllMocks();
  });

  afterEach(function () {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const propiedad of PROPIEDADES) {
      Reflect.deleteProperty(globalThis, propiedad);
    }
  });

  describe('en desarrollo (npm run dev:web)', function () {
    it('atiende push y clic, y toma el control sin esperar', async function () {
      const { eventos, skipWaiting } = await cargarTrabajador(true);

      expect(eventos).toEqual(expect.arrayContaining(['push', 'notificationclick']));
      expect(skipWaiting).toHaveBeenCalled();
      expect(clientsClaim).toHaveBeenCalled();
    });

    it('no precachea ni registra rutas, así no sirve versiones viejas ni interfiere con HMR', async function () {
      await cargarTrabajador(true);

      expect(precacheAndRoute).not.toHaveBeenCalled();
      expect(cleanupOutdatedCaches).not.toHaveBeenCalled();
      expect(registerRoute).not.toHaveBeenCalled();
      expect(NavigationRoute).not.toHaveBeenCalled();
    });

    it('no escucha fetch: ninguna petición, tampoco /api, pasa por el worker', async function () {
      const { eventos } = await cargarTrabajador(true);

      expect(eventos).not.toContain('fetch');
    });
  });

  describe('en producción', function () {
    it('precachea el manifiesto y limpia cachés viejas', async function () {
      await cargarTrabajador(false);

      expect(precacheAndRoute).toHaveBeenCalledTimes(1);
      expect(Array.isArray(vi.mocked(precacheAndRoute).mock.calls[0][0])).toBe(true);
      expect(cleanupOutdatedCaches).toHaveBeenCalled();
    });

    it('solo registra la navegación de la SPA hacia index.html, excluyendo /api', async function () {
      const { eventos } = await cargarTrabajador(false);

      expect(createHandlerBoundToURL).toHaveBeenCalledWith('index.html');
      expect(registerRoute).toHaveBeenCalledTimes(1);
      const ruta = vi.mocked(registerRoute).mock.calls[0][0] as unknown as {
        manejador: unknown;
        opciones: { denylist: RegExp[] };
      };
      expect(ruta).toBeInstanceOf(NavigationRoute);
      expect(ruta.manejador).toBe('manejador-index');
      expect(ruta.opciones.denylist).toEqual(RUTAS_FUERA_DEL_TRABAJADOR);
      expect(
        ruta.opciones.denylist.some(function (patron) {
          return patron.test('/api/ventas/pedidos');
        }),
      ).toBe(true);
      expect(eventos).toEqual(expect.arrayContaining(['push', 'notificationclick']));
      expect(eventos).not.toContain('fetch');
    });
  });

  describe('rutas excluidas', function () {
    it.each(['/api', '/api/', '/api/ventas/pedidos', '/api/tiempo-real/eventos', '/api?x=1'])(
      '%s queda fuera del worker',
      function (ruta) {
        expect(quedaFueraDelTrabajador(ruta)).toBe(true);
      },
    );

    it.each(['/', '/pedidos', '/pedidos/57', '/catalogo?api=1'])(
      '%s sigue siendo una ruta de la SPA',
      function (ruta) {
        expect(quedaFueraDelTrabajador(ruta)).toBe(false);
      },
    );
  });
});
