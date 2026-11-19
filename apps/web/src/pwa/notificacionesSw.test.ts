import {
  abrirRuta,
  alRecibirPush,
  alTocarNotificacion,
  leerNotificacion,
  MENSAJE_ABRIR_RUTA,
  mostrarNotificacion,
  NOTIFICACION_GENERICA,
  rutaDeMensaje,
  rutaSegura,
  type ClientesTrabajador,
  type DatosPush,
  type VentanaCliente,
} from './notificacionesSw';

const CARGA = {
  titulo: 'Pedido nuevo',
  cuerpo: 'Llegó el pedido #57',
  url: '/pedidos/57',
  etiqueta: 'pedido-57',
};

function datos(valor: unknown): DatosPush {
  return {
    json: function () {
      return valor;
    },
  };
}

function crearVentana(): VentanaCliente {
  return { focus: vi.fn().mockResolvedValue(undefined), postMessage: vi.fn() };
}

function crearClientes(ventanas: VentanaCliente[]): ClientesTrabajador {
  return {
    matchAll: vi.fn().mockResolvedValue(ventanas),
    openWindow: vi.fn().mockResolvedValue(null),
  };
}

describe('notificaciones del service worker', function () {
  describe('lectura de la carga', function () {
    it('usa el título, el cuerpo, la ruta y la etiqueta enviados', function () {
      expect(leerNotificacion(datos(CARGA))).toEqual(CARGA);
    });

    it.each([
      ['sin datos', null],
      [
        'JSON inválido',
        {
          json: vi.fn().mockImplementation(function () {
            throw new SyntaxError('x');
          }),
        },
      ],
      ['sin título', datos({ cuerpo: 'x' })],
      ['un valor que no es objeto', datos('texto')],
    ])('con %s muestra una notificación genérica', function (_caso, valor) {
      expect(leerNotificacion(valor as DatosPush | null)).toEqual(NOTIFICACION_GENERICA);
    });

    it.each(['https://otro.sitio/robo', '//otro.sitio/robo', 'javascript:alert(1)', 42])(
      'una ruta externa o inválida (%s) se reemplaza por la lista de pedidos',
      function (url) {
        expect(leerNotificacion(datos({ ...CARGA, url })).url).toBe('/pedidos');
        expect(rutaSegura(url)).toBe('/pedidos');
      },
    );
  });

  it('al recibir un push siempre muestra una notificación y espera a que se muestre', async function () {
    const registro = { showNotification: vi.fn().mockResolvedValue(undefined) };
    const esperas: Promise<unknown>[] = [];

    alRecibirPush(registro, {
      data: datos(CARGA),
      waitUntil: function (promesa) {
        esperas.push(promesa);
      },
    });
    await Promise.all(esperas);

    expect(esperas).toHaveLength(1);
    expect(registro.showNotification).toHaveBeenCalledWith('Pedido nuevo', {
      body: 'Llegó el pedido #57',
      tag: 'pedido-57',
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { url: '/pedidos/57' },
    });
  });

  it('una carga inválida también muestra una notificación', async function () {
    const registro = { showNotification: vi.fn().mockResolvedValue(undefined) };

    await mostrarNotificacion(registro, null);

    expect(registro.showNotification).toHaveBeenCalledWith(
      'Almacenity',
      expect.objectContaining({ data: { url: '/pedidos' } }),
    );
  });

  describe('al tocar la notificación', function () {
    function tocar(clientes: ClientesTrabajador, dato: unknown) {
      const esperas: Promise<unknown>[] = [];
      const cerrar = vi.fn();
      alTocarNotificacion(clientes, {
        notification: { data: dato, close: cerrar },
        waitUntil: function (promesa) {
          esperas.push(promesa);
        },
      });
      return { cerrar, terminado: Promise.all(esperas) };
    }

    it('cierra la notificación, enfoca la app abierta y le pide abrir el pedido', async function () {
      const ventana = crearVentana();
      const clientes = crearClientes([ventana, crearVentana()]);

      const { cerrar, terminado } = tocar(clientes, { url: '/pedidos/57' });
      await terminado;

      expect(cerrar).toHaveBeenCalled();
      expect(clientes.matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
      expect(ventana.focus).toHaveBeenCalled();
      expect(ventana.postMessage).toHaveBeenCalledWith({
        tipo: MENSAJE_ABRIR_RUTA,
        url: '/pedidos/57',
      });
      expect(clientes.openWindow).not.toHaveBeenCalled();
    });

    it('el aviso de empaque abre la bandeja de empaque', async function () {
      const ventana = crearVentana();
      const clientes = crearClientes([ventana]);

      await tocar(clientes, { url: '/empaque' }).terminado;
      await tocar(crearClientes([]), { url: '/empaque' }).terminado;

      expect(ventana.postMessage).toHaveBeenCalledWith({
        tipo: MENSAJE_ABRIR_RUTA,
        url: '/empaque',
      });
      expect(rutaDeMensaje({ tipo: MENSAJE_ABRIR_RUTA, url: '/empaque' })).toBe('/empaque');
    });

    it('la carga del aviso de empaque se muestra con su título y lleva a /empaque', async function () {
      const registro = { showNotification: vi.fn().mockResolvedValue(undefined) };

      await mostrarNotificacion(
        registro,
        datos({
          titulo: 'Pedido #57 listo para empacar',
          cuerpo: 'Ya está facturado. Ábrelo en la bandeja de empaque.',
          url: '/empaque',
          etiqueta: 'empaque-57',
        }),
      );

      expect(registro.showNotification).toHaveBeenCalledWith(
        'Pedido #57 listo para empacar',
        expect.objectContaining({ tag: 'empaque-57', data: { url: '/empaque' } }),
      );
    });

    it('si la app no está abierta, abre una ventana en el pedido', async function () {
      const clientes = crearClientes([]);

      await tocar(clientes, { url: '/pedidos/57' }).terminado;

      expect(clientes.openWindow).toHaveBeenCalledWith('/pedidos/57');
    });

    it('sin una ruta válida abre la lista de pedidos', async function () {
      const clientes = crearClientes([]);

      await tocar(clientes, { url: 'https://otro.sitio' }).terminado;

      expect(clientes.openWindow).toHaveBeenCalledWith('/pedidos');
    });

    it('abrirRuta reutiliza la primera ventana', async function () {
      const ventana = crearVentana();

      await abrirRuta(crearClientes([ventana]), '/pedidos/1');

      expect(ventana.postMessage).toHaveBeenCalledTimes(1);
    });
  });

  it('la app solo acepta mensajes de apertura con rutas internas', function () {
    expect(rutaDeMensaje({ tipo: MENSAJE_ABRIR_RUTA, url: '/pedidos/9' })).toBe('/pedidos/9');
    expect(rutaDeMensaje({ tipo: MENSAJE_ABRIR_RUTA, url: '//malo' })).toBe('/pedidos');
    expect(rutaDeMensaje({ tipo: 'otro', url: '/pedidos/9' })).toBeNull();
    expect(rutaDeMensaje('texto')).toBeNull();
    expect(rutaDeMensaje(null)).toBeNull();
  });
});
