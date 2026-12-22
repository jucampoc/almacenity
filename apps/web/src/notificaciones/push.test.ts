import { ErrorApi } from '../api/cliente';
import {
  eliminarSuscripcionDeEmpresa,
  guardarSuscripcionPush,
  obtenerConfiguracionPush,
} from '../api/notificaciones';
import {
  CLAVE_PUSH,
  crearSuscripcion,
  desinstalarPush,
  ENDPOINT_PUSH,
  instalarPush,
  OTRA_CLAVE_PUSH,
} from '../pruebas/push';
import {
  activarPushDesdeGesto,
  claveAplicacion,
  ESPERA_TRABAJADOR_MS,
  EvaluacionCancelada,
  evaluarPush,
  retirarPushDelDispositivo,
} from './push';

vi.mock('../api/notificaciones', function () {
  return {
    obtenerConfiguracionPush: vi.fn(),
    guardarSuscripcionPush: vi.fn(),
    eliminarSuscripcionPush: vi.fn(),
    eliminarSuscripcionDeEmpresa: vi.fn(),
  };
});

const configuracion = vi.mocked(obtenerConfiguracionPush);
const guardar = vi.mocked(guardarSuscripcionPush);
const eliminarDeEmpresa = vi.mocked(eliminarSuscripcionDeEmpresa);

function siempre() {
  return true;
}

function interactiva() {
  return evaluarPush({ interactivo: true, vigente: siempre });
}

function restaurada() {
  return evaluarPush({ interactivo: false, vigente: siempre });
}

describe('evaluarPush', function () {
  beforeEach(function () {
    configuracion.mockReset();
    configuracion.mockResolvedValue({ clavePublica: CLAVE_PUSH });
    guardar.mockReset();
    guardar.mockResolvedValue(undefined);
    eliminarDeEmpresa.mockReset();
    eliminarDeEmpresa.mockResolvedValue(undefined);
  });

  afterEach(function () {
    vi.useRealTimers();
    desinstalarPush();
  });

  describe('permiso ya concedido', function () {
    it('no vuelve a pedirlo y registra la suscripción existente para la cuenta', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });

      await expect(interactiva()).resolves.toBe('activo');

      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
      expect(navegador.pushManager.subscribe).not.toHaveBeenCalled();
      expect(guardar).toHaveBeenCalledWith({
        endpoint: ENDPOINT_PUSH,
        p256dh: 'clave-p256dh',
        auth: 'clave-auth',
      });
    });

    it('al restaurar la sesión crea la suscripción si el dispositivo no tenía', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: null });

      await expect(restaurada()).resolves.toBe('activo');

      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
      expect(navegador.pushManager.subscribe).toHaveBeenCalledWith({
        userVisibleOnly: true,
        applicationServerKey: claveAplicacion(CLAVE_PUSH),
      });
      expect(guardar).toHaveBeenCalledTimes(1);
    });

    it('reemplaza una suscripción creada con otra clave del servidor', async function () {
      const vieja = crearSuscripcion(OTRA_CLAVE_PUSH);
      const navegador = instalarPush({ permiso: 'granted', suscripcion: vieja });

      await expect(restaurada()).resolves.toBe('activo');

      expect(vieja.unsubscribe).toHaveBeenCalled();
      expect(navegador.pushManager.subscribe).toHaveBeenCalledTimes(1);
    });

    it('si el servidor no guarda una suscripción nueva la retira del navegador y falla', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: null });
      const nueva = crearSuscripcion();
      navegador.pushManager.subscribe.mockResolvedValue(nueva);
      guardar.mockRejectedValue(new ErrorApi(503, ['Sin conexión']));

      await expect(restaurada()).rejects.toBeInstanceOf(ErrorApi);

      expect(nueva.unsubscribe).toHaveBeenCalled();
    });

    it('si el navegador rechaza la suscripción queda bloqueado', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: null });
      navegador.pushManager.subscribe.mockRejectedValue(
        new DOMException('Denegado', 'NotAllowedError'),
      );

      await expect(restaurada()).resolves.toBe('bloqueado');
      expect(guardar).not.toHaveBeenCalled();
    });
  });

  describe('permiso en default', function () {
    it('al iniciar sesión con el gesto vigente lo pide una vez y suscribe', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: true });

      await expect(interactiva()).resolves.toBe('activo');

      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
      expect(navegador.pushManager.subscribe).toHaveBeenCalledTimes(1);
      expect(guardar).toHaveBeenCalledTimes(1);
    });

    it('si el gesto ya no está vigente no abre el diálogo y requiere un gesto nuevo', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: false });

      await expect(interactiva()).resolves.toBe('requiere-gesto');

      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
      expect(guardar).not.toHaveBeenCalled();
    });

    it('sin la API de activación lo intenta y, si el navegador no responde, requiere un gesto', async function () {
      const navegador = instalarPush({
        permiso: 'default',
        gesto: null,
        respuestaPermiso: 'default',
      });

      await expect(interactiva()).resolves.toBe('requiere-gesto');

      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
      expect(navegador.pushManager.subscribe).not.toHaveBeenCalled();
    });

    it('si pedir el permiso lanza un error requiere un gesto', async function () {
      const navegador = instalarPush({ permiso: 'default' });
      navegador.notificacion.requestPermission.mockRejectedValue(new TypeError('sin gesto'));

      await expect(interactiva()).resolves.toBe('requiere-gesto');
    });

    it('si la persona lo deniega en el diálogo queda bloqueado', async function () {
      instalarPush({ permiso: 'default', respuestaPermiso: 'denied' });

      await expect(interactiva()).resolves.toBe('bloqueado');
      expect(guardar).not.toHaveBeenCalled();
    });

    it('al restaurar la sesión nunca abre el diálogo', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: true });

      await expect(restaurada()).resolves.toBe('requiere-gesto');

      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });
  });

  it('con el permiso denegado no vuelve a invocar el diálogo', async function () {
    const navegador = instalarPush({ permiso: 'denied' });

    await expect(interactiva()).resolves.toBe('bloqueado');

    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });

  describe('sin capacidad de operar no pide permiso', function () {
    it('navegador incompatible', async function () {
      instalarPush({ soportado: false });

      await expect(interactiva()).resolves.toBe('no-soportado');
      expect(configuracion).not.toHaveBeenCalled();
    });

    it('contexto inseguro', async function () {
      instalarPush({ soportado: false, seguro: false });

      await expect(interactiva()).resolves.toBe('inseguro');
    });

    it('servidor sin VAPID', async function () {
      configuracion.mockResolvedValue({ clavePublica: null });
      const navegador = instalarPush({ permiso: 'default' });

      await expect(interactiva()).resolves.toBe('sin-configurar');

      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });

    it('servidor sin VAPID con permiso denegado no manda a cambiar el navegador', async function () {
      configuracion.mockResolvedValue({ clavePublica: null });
      instalarPush({ permiso: 'denied' });

      await expect(interactiva()).resolves.toBe('sin-configurar');
    });

    it('service worker que nunca se activa', async function () {
      vi.useFakeTimers();
      const navegador = instalarPush({ permiso: 'default', trabajador: 'nunca' });

      const resultado = interactiva();
      await vi.advanceTimersByTimeAsync(ESPERA_TRABAJADOR_MS);

      await expect(resultado).resolves.toBe('sin-trabajador');
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });
  });

  describe('service worker lento', function () {
    it('si se activa a tiempo y el gesto sigue vigente pide el permiso', async function () {
      vi.useFakeTimers();
      let activar: () => void = function () {};
      const navegador = instalarPush({
        permiso: 'default',
        trabajador: new Promise(function (resolver) {
          activar = resolver;
        }),
      });

      const resultado = interactiva();
      await vi.advanceTimersByTimeAsync(1000);
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
      activar();

      await expect(resultado).resolves.toBe('activo');
      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
    });

    it('si el gesto expira mientras espera no abre el diálogo y requiere un gesto', async function () {
      vi.useFakeTimers();
      let activar: () => void = function () {};
      const navegador = instalarPush({
        permiso: 'default',
        trabajador: new Promise(function (resolver) {
          activar = resolver;
        }),
      });

      const resultado = interactiva();
      await vi.advanceTimersByTimeAsync(4000);
      navegador.activacion.isActive = false;
      activar();

      await expect(resultado).resolves.toBe('requiere-gesto');
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['al leer la suscripción existente', 'getSubscription'],
    ['al crear la suscripción', 'subscribe'],
  ] as const)('si la sesión cambia %s no registra la suscripción', async function (_caso, paso) {
    const navegador = instalarPush({ permiso: 'granted', suscripcion: null });
    let vigente = true;
    navegador.pushManager[paso].mockImplementation(function () {
      vigente = false;
      return Promise.resolve(crearSuscripcion());
    });

    await expect(
      evaluarPush({
        interactivo: false,
        vigente: function () {
          return vigente;
        },
      }),
    ).rejects.toBeInstanceOf(EvaluacionCancelada);

    expect(guardar).not.toHaveBeenCalled();
  });

  it('si la sesión cambió antes de guardar cancela sin registrar la suscripción', async function () {
    instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });
    let vigente = true;
    configuracion.mockImplementation(function () {
      vigente = false;
      return Promise.resolve({ clavePublica: CLAVE_PUSH });
    });

    await expect(
      evaluarPush({
        interactivo: true,
        vigente: function () {
          return vigente;
        },
      }),
    ).rejects.toBeInstanceOf(EvaluacionCancelada);

    expect(guardar).not.toHaveBeenCalled();
  });
});

describe('activarPushDesdeGesto', function () {
  beforeEach(function () {
    configuracion.mockReset();
    configuracion.mockResolvedValue({ clavePublica: CLAVE_PUSH });
    guardar.mockReset();
    guardar.mockResolvedValue(undefined);
  });

  afterEach(desinstalarPush);

  it('pide el permiso de inmediato, antes de cualquier consulta, y luego suscribe', async function () {
    const navegador = instalarPush({ permiso: 'default' });

    const resultado = activarPushDesdeGesto(siempre);

    expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
    expect(configuracion).not.toHaveBeenCalled();
    await expect(resultado).resolves.toBe('activo');
    expect(guardar).toHaveBeenCalledTimes(1);
  });

  it('si la persona cierra el diálogo sigue requiriendo un gesto', async function () {
    instalarPush({ permiso: 'default', respuestaPermiso: 'default' });

    await expect(activarPushDesdeGesto(siempre)).resolves.toBe('requiere-gesto');
    expect(guardar).not.toHaveBeenCalled();
  });

  it('con el permiso denegado no abre el diálogo', async function () {
    const navegador = instalarPush({ permiso: 'denied' });

    await expect(activarPushDesdeGesto(siempre)).resolves.toBe('bloqueado');
    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
  });
});

describe('retirarPushDelDispositivo', function () {
  beforeEach(function () {
    eliminarDeEmpresa.mockReset();
    eliminarDeEmpresa.mockResolvedValue(undefined);
  });

  afterEach(desinstalarPush);

  it('borra la suscripción del servidor con la empresa anterior y la retira del navegador', async function () {
    const suscripcion = crearSuscripcion();
    instalarPush({ permiso: 'granted', suscripcion });

    await retirarPushDelDispositivo('bodega');

    expect(eliminarDeEmpresa).toHaveBeenCalledWith('bodega', { endpoint: ENDPOINT_PUSH });
    expect(suscripcion.unsubscribe).toHaveBeenCalled();
  });

  it('sin empresa igual la retira del navegador', async function () {
    const suscripcion = crearSuscripcion();
    instalarPush({ permiso: 'granted', suscripcion });

    await retirarPushDelDispositivo(null);

    expect(eliminarDeEmpresa).not.toHaveBeenCalled();
    expect(suscripcion.unsubscribe).toHaveBeenCalled();
  });

  it('si el servidor falla, no rompe el cierre de sesión', async function () {
    const suscripcion = crearSuscripcion();
    instalarPush({ permiso: 'granted', suscripcion });
    eliminarDeEmpresa.mockRejectedValue(new TypeError('sin red'));

    await expect(retirarPushDelDispositivo('bodega')).resolves.toBeUndefined();
    expect(suscripcion.unsubscribe).toHaveBeenCalled();
  });

  it('sin soporte o sin suscripción no hace nada', async function () {
    instalarPush({ soportado: false });
    await expect(retirarPushDelDispositivo('bodega')).resolves.toBeUndefined();
    instalarPush({ suscripcion: null });
    await expect(retirarPushDelDispositivo('bodega')).resolves.toBeUndefined();

    expect(eliminarDeEmpresa).not.toHaveBeenCalled();
  });
});

it('decodifica la clave pública base64url a 65 bytes', function () {
  const bytes = claveAplicacion(CLAVE_PUSH);

  expect(bytes).toHaveLength(65);
  expect(bytes[0]).toBe(4);
});
