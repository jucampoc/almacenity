import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../api/cliente';
import {
  eliminarSuscripcionConToken,
  eliminarSuscripcionPush,
  guardarSuscripcionPush,
  obtenerConfiguracionPush,
} from '../api/notificaciones';
import { AjustesNotificaciones } from './AjustesNotificaciones';
import { claveAplicacion, ESPERA_TRABAJADOR_MS, retirarPushDelDispositivo } from './push';
import { TEXTOS_ESTADO_PUSH } from './textosPush';
import { MENSAJE_FALLO_ACTIVACION, MENSAJE_SIN_PERMISO_PUSH, usePush } from './usePush';

vi.mock('../api/notificaciones', function () {
  return {
    obtenerConfiguracionPush: vi.fn(),
    guardarSuscripcionPush: vi.fn(),
    eliminarSuscripcionPush: vi.fn(),
    eliminarSuscripcionConToken: vi.fn(),
  };
});

const CLAVE =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const OTRA_CLAVE =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/dispositivo';

const configuracion = vi.mocked(obtenerConfiguracionPush);
const guardar = vi.mocked(guardarSuscripcionPush);
const eliminar = vi.mocked(eliminarSuscripcionPush);
const eliminarConToken = vi.mocked(eliminarSuscripcionConToken);

interface SuscripcionSimulada {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer | null };
  toJSON: () => PushSubscriptionJSON;
  unsubscribe: ReturnType<typeof vi.fn>;
}

function crearSuscripcion(clave = CLAVE): SuscripcionSimulada {
  return {
    endpoint: ENDPOINT,
    options: { applicationServerKey: claveAplicacion(clave).buffer },
    toJSON: function () {
      return { endpoint: ENDPOINT, keys: { p256dh: 'clave-p256dh', auth: 'clave-auth' } };
    },
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

interface Entorno {
  permiso?: NotificationPermission;
  respuestaPermiso?: NotificationPermission;
  conTrabajador?: boolean;
  suscripcion?: SuscripcionSimulada | null;
  soportado?: boolean;
  seguro?: boolean;
}

const pushManager = { getSubscription: vi.fn(), subscribe: vi.fn() };
const notificacion = {
  permission: 'default' as NotificationPermission,
  requestPermission: vi.fn(),
};

function instalar(entorno: Entorno = {}) {
  const soportado = entorno.soportado ?? true;
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: entorno.seguro ?? true,
  });
  if (!soportado) {
    return;
  }
  notificacion.permission = entorno.permiso ?? 'default';
  notificacion.requestPermission.mockResolvedValue(entorno.respuestaPermiso ?? 'granted');
  pushManager.getSubscription.mockResolvedValue(entorno.suscripcion ?? null);
  vi.stubGlobal('Notification', notificacion);
  vi.stubGlobal('PushManager', function () {});
  const registro = { active: {}, pushManager };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi
        .fn()
        .mockResolvedValue(entorno.conTrabajador === false ? undefined : registro),
      ready:
        entorno.conTrabajador === false ? new Promise(function () {}) : Promise.resolve(registro),
    },
  });
}

function tarjeta() {
  return screen.queryByRole('region', { name: 'Avisos de pedidos nuevos' });
}

function vigilarTarjeta(contenedor: HTMLElement) {
  const registro = { aparecio: false };
  const observador = new MutationObserver(function () {
    if (contenedor.childNodes.length > 0) {
      registro.aparecio = true;
    }
  });
  observador.observe(contenedor, { childList: true, subtree: true });
  return {
    registro,
    detener: function () {
      observador.disconnect();
    },
  };
}

function esperarSinTarjeta(contenedor: HTMLElement) {
  return waitFor(function () {
    expect(tarjeta()).not.toBeInTheDocument();
    expect(contenedor).toBeEmptyDOMElement();
  });
}

function boton(nombre: string) {
  return screen.findByRole('button', { name: nombre });
}

describe('AjustesNotificaciones', function () {
  beforeEach(function () {
    configuracion.mockReset();
    configuracion.mockResolvedValue({ clavePublica: CLAVE });
    guardar.mockReset();
    guardar.mockResolvedValue(undefined);
    eliminar.mockReset();
    eliminar.mockResolvedValue(undefined);
    eliminarConToken.mockReset();
    eliminarConToken.mockResolvedValue(undefined);
    pushManager.getSubscription.mockReset();
    pushManager.subscribe.mockReset();
    notificacion.requestPermission.mockReset();
  });

  afterEach(function () {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
    Reflect.deleteProperty(window, 'isSecureContext');
  });

  describe('estados sin acción posible', function () {
    it('explica que el navegador no admite notificaciones', async function () {
      instalar({ soportado: false });
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH['no-soportado'])).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(configuracion).not.toHaveBeenCalled();
    });

    it('explica que hace falta HTTPS si la conexión no es segura', async function () {
      instalar({ soportado: false, seguro: false });
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH.inseguro)).toBeInTheDocument();
    });

    it('explica cómo desbloquearlas si el permiso está denegado', async function () {
      instalar({ permiso: 'denied' });
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH.bloqueado)).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('si el service worker no queda activo a tiempo, pide recargar', async function () {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        instalar({ conTrabajador: false });
        const { container } = render(<AjustesNotificaciones />);
        await act(async function () {
          await vi.advanceTimersByTimeAsync(ESPERA_TRABAJADOR_MS - 1);
        });
        expect(container).toBeEmptyDOMElement();

        await act(async function () {
          await vi.advanceTimersByTimeAsync(1);
        });

        expect(screen.getByText(TEXTOS_ESTADO_PUSH['sin-trabajador'])).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('espera a que el service worker recién registrado quede activo, como en desarrollo', async function () {
      instalar();
      let activar: (valor: unknown) => void = function () {};
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          getRegistration: vi.fn().mockResolvedValue(undefined),
          ready: new Promise(function (resolver) {
            activar = resolver;
          }),
        },
      });
      const { container } = render(<AjustesNotificaciones />);
      expect(container).toBeEmptyDOMElement();

      act(function () {
        activar({ active: {}, pushManager });
      });

      expect(
        await screen.findByRole('button', { name: 'Activar notificaciones' }),
      ).toBeInTheDocument();
      expect(screen.queryByText(TEXTOS_ESTADO_PUSH['sin-trabajador'])).not.toBeInTheDocument();
    });

    it('un registro que todavía se instala también espera a quedar activo', async function () {
      instalar();
      const instalando = { active: null, pushManager };
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          getRegistration: vi.fn().mockResolvedValue(instalando),
          ready: Promise.resolve({ active: {}, pushManager }),
        },
      });
      render(<AjustesNotificaciones />);

      expect(
        await screen.findByRole('button', { name: 'Activar notificaciones' }),
      ).toBeInTheDocument();
    });

    it('sin claves en el servidor lo indica', async function () {
      instalar();
      configuracion.mockResolvedValue({ clavePublica: null });
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH['sin-configurar'])).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('textos configurables', function () {
    it('usa el título y la descripción indicados mientras está inactivo', async function () {
      instalar();
      render(
        <AjustesNotificaciones
          titulo="Avisos de pedidos para empacar"
          descripcion="Te avisaremos cuando un pedido quede listo para empacar."
        />,
      );

      expect(
        await screen.findByText('Te avisaremos cuando un pedido quede listo para empacar.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Avisos de pedidos para empacar' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Activar notificaciones' })).toBeInTheDocument();
    });

    it('en los demás estados conserva la explicación estándar', async function () {
      instalar({ permiso: 'denied' });
      render(
        <AjustesNotificaciones
          titulo="Avisos de pedidos para empacar"
          descripcion="Te avisaremos cuando un pedido quede listo para empacar."
        />,
      );

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH.bloqueado)).toBeInTheDocument();
      expect(
        screen.queryByText('Te avisaremos cuando un pedido quede listo para empacar.'),
      ).not.toBeInTheDocument();
    });
  });

  describe('activar', function () {
    it('solo pide permiso con la acción explícita, guarda la suscripción y oculta la tarjeta', async function () {
      const usuario = userEvent.setup();
      instalar();
      pushManager.subscribe.mockResolvedValue(crearSuscripcion());
      const { container } = render(<AjustesNotificaciones />);

      const activar = await boton('Activar notificaciones');
      expect(notificacion.requestPermission).not.toHaveBeenCalled();
      await usuario.click(activar);

      await waitFor(function () {
        expect(tarjeta()).not.toBeInTheDocument();
      });
      expect(notificacion.requestPermission).toHaveBeenCalledTimes(1);
      const opciones = pushManager.subscribe.mock.calls[0][0] as PushSubscriptionOptionsInit;
      expect(opciones.userVisibleOnly).toBe(true);
      expect(opciones.applicationServerKey).toEqual(claveAplicacion(CLAVE));
      expect(guardar).toHaveBeenCalledWith({
        endpoint: ENDPOINT,
        p256dh: 'clave-p256dh',
        auth: 'clave-auth',
      });
      await esperarSinTarjeta(container);
    });

    it('si el usuario bloquea el permiso muestra cómo desbloquearlo', async function () {
      const usuario = userEvent.setup();
      instalar({ respuestaPermiso: 'denied' });
      render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH.bloqueado)).toBeInTheDocument();
      expect(pushManager.subscribe).not.toHaveBeenCalled();
      expect(guardar).not.toHaveBeenCalled();
    });

    it('si cierra el diálogo sin decidir, puede intentarlo de nuevo', async function () {
      const usuario = userEvent.setup();
      instalar({ respuestaPermiso: 'default' });
      render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_SIN_PERMISO_PUSH);
      expect(screen.getByRole('button', { name: 'Activar notificaciones' })).toBeEnabled();
    });

    it('si el navegador rechaza la suscripción por permisos, queda bloqueado', async function () {
      const usuario = userEvent.setup();
      instalar();
      pushManager.subscribe.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
      render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH.bloqueado)).toBeInTheDocument();
    });

    it('si falla el servicio push del navegador muestra un error en español', async function () {
      const usuario = userEvent.setup();
      instalar();
      pushManager.subscribe.mockRejectedValue(new DOMException('push service error', 'AbortError'));
      render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_FALLO_ACTIVACION);
    });

    it('si el servidor no guarda la suscripción, la retira del navegador y muestra el error', async function () {
      const usuario = userEvent.setup();
      const suscripcion = crearSuscripcion();
      instalar();
      pushManager.subscribe.mockResolvedValue(suscripcion);
      guardar.mockRejectedValue(new ErrorApi(403, ['No tienes permiso para realizar esta acción']));
      render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No tienes permiso para realizar esta acción',
      );
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Activar notificaciones' })).toBeInTheDocument();
    });

    it('reutiliza la suscripción existente si es de la misma clave', async function () {
      const usuario = userEvent.setup();
      instalar();
      pushManager.getSubscription
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(crearSuscripcion());
      const { container } = render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      await esperarSinTarjeta(container);
      expect(pushManager.subscribe).not.toHaveBeenCalled();
    });

    it('si la clave del servidor cambió, renueva la suscripción', async function () {
      const usuario = userEvent.setup();
      const vieja = crearSuscripcion(OTRA_CLAVE);
      instalar();
      pushManager.getSubscription.mockResolvedValueOnce(null).mockResolvedValueOnce(vieja);
      pushManager.subscribe.mockResolvedValue(crearSuscripcion());
      const { container } = render(<AjustesNotificaciones />);

      await usuario.click(await boton('Activar notificaciones'));

      await esperarSinTarjeta(container);
      expect(vieja.unsubscribe).toHaveBeenCalled();
      expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('estado inicial', function () {
    it('con las notificaciones activas no muestra la tarjeta en ningún momento', async function () {
      instalar({ permiso: 'granted', suscripcion: crearSuscripcion() });
      const contenedor = document.createElement('div');
      document.body.appendChild(contenedor);
      const vigilancia = vigilarTarjeta(contenedor);

      render(<AjustesNotificaciones />, { container: contenedor });
      await waitFor(function () {
        expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ endpoint: ENDPOINT }));
      });
      await act(async function () {
        await Promise.resolve();
      });
      vigilancia.detener();

      expect(vigilancia.registro.aparecio).toBe(false);
      expect(contenedor).toBeEmptyDOMElement();
      expect(screen.queryByText('Avisos de pedidos nuevos')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /notificaciones/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('mientras comprueba el estado no muestra la tarjeta', function () {
      instalar({ permiso: 'granted', suscripcion: crearSuscripcion() });
      configuracion.mockReturnValue(new Promise(function () {}));

      const { container } = render(<AjustesNotificaciones />);

      expect(container).toBeEmptyDOMElement();
    });

    it('una suscripción de otra clave se retira y muestra la tarjeta para activarlas', async function () {
      const vieja = crearSuscripcion(OTRA_CLAVE);
      instalar({ permiso: 'granted', suscripcion: vieja });
      render(<AjustesNotificaciones />);

      expect(await boton('Activar notificaciones')).toBeInTheDocument();
      expect(tarjeta()).toHaveTextContent(TEXTOS_ESTADO_PUSH.inactivo);
      expect(vieja.unsubscribe).toHaveBeenCalled();
      expect(guardar).not.toHaveBeenCalled();
    });

    it('si falla la comprobación inicial muestra la tarjeta con el error para reintentar', async function () {
      instalar();
      configuracion.mockRejectedValue(new ErrorApi(503, ['No se pudo conectar con el servidor']));
      render(<AjustesNotificaciones />);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
      expect(screen.getByRole('button', { name: 'Activar notificaciones' })).toBeInTheDocument();
    });

    it.each([
      ['navegador no compatible', { soportado: false }, 'no-soportado'],
      ['sin HTTPS', { soportado: false, seguro: false }, 'inseguro'],
      ['permiso bloqueado', { permiso: 'denied' as NotificationPermission }, 'bloqueado'],
      ['inactivo', {}, 'inactivo'],
    ] as const)('con %s muestra la tarjeta completa', async function (_caso, entorno, estado) {
      instalar(entorno);
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH[estado])).toBeInTheDocument();
      expect(tarjeta()).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Avisos de pedidos nuevos' })).toBeInTheDocument();
    });

    it('con el servidor sin configurar muestra la tarjeta completa', async function () {
      instalar();
      configuracion.mockResolvedValue({ clavePublica: null });
      render(<AjustesNotificaciones />);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH['sin-configurar'])).toBeInTheDocument();
      expect(tarjeta()).toBeInTheDocument();
    });
  });

  describe('desactivar (usePush)', function () {
    it('elimina la suscripción del servidor y del navegador', async function () {
      const suscripcion = crearSuscripcion();
      instalar({ permiso: 'granted', suscripcion });
      const { result } = renderHook(usePush);
      await waitFor(function () {
        expect(result.current.estado).toBe('activo');
      });

      await act(async function () {
        await result.current.desactivar();
      });

      expect(result.current.estado).toBe('inactivo');
      expect(eliminar).toHaveBeenCalledWith({ endpoint: ENDPOINT });
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
    });

    it('si el servidor falla, igual la retira del navegador e informa el error', async function () {
      const suscripcion = crearSuscripcion();
      instalar({ permiso: 'granted', suscripcion });
      eliminar.mockRejectedValue(new ErrorApi(503, ['No se pudo conectar con el servidor']));
      const { result } = renderHook(usePush);
      await waitFor(function () {
        expect(result.current.estado).toBe('activo');
      });

      await act(async function () {
        await result.current.desactivar();
      });

      expect(result.current.error).toBe('No se pudo conectar con el servidor');
      expect(result.current.estado).toBe('inactivo');
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
    });
  });

  describe('al cerrar sesión', function () {
    it('retira la suscripción del dispositivo y la borra del servidor con el token anterior', async function () {
      const suscripcion = crearSuscripcion();
      instalar({ permiso: 'granted', suscripcion });

      await retirarPushDelDispositivo('token-anterior');

      expect(eliminarConToken).toHaveBeenCalledWith('token-anterior', { endpoint: ENDPOINT });
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
    });

    it('sin token igual la retira del navegador', async function () {
      const suscripcion = crearSuscripcion();
      instalar({ permiso: 'granted', suscripcion });

      await retirarPushDelDispositivo(null);

      expect(eliminarConToken).not.toHaveBeenCalled();
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
    });

    it('si el servidor falla, no rompe el cierre de sesión', async function () {
      const suscripcion = crearSuscripcion();
      instalar({ permiso: 'granted', suscripcion });
      eliminarConToken.mockRejectedValue(new TypeError('sin red'));

      await expect(retirarPushDelDispositivo('token')).resolves.toBeUndefined();
      expect(suscripcion.unsubscribe).toHaveBeenCalled();
    });

    it('sin soporte o sin suscripción no hace nada', async function () {
      instalar({ soportado: false });
      await expect(retirarPushDelDispositivo('token')).resolves.toBeUndefined();
      instalar({ suscripcion: null });
      await expect(retirarPushDelDispositivo('token')).resolves.toBeUndefined();

      expect(eliminarConToken).not.toHaveBeenCalled();
    });
  });

  it('decodifica la clave pública base64url a 65 bytes', function () {
    const bytes = claveAplicacion(CLAVE);

    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });
});
