import { claveAplicacion } from '../notificaciones/push';

export const CLAVE_PUSH =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
export const OTRA_CLAVE_PUSH =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
export const ENDPOINT_PUSH = 'https://fcm.googleapis.com/fcm/send/dispositivo';

export interface SuscripcionSimulada {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer | null };
  toJSON: () => PushSubscriptionJSON;
  unsubscribe: ReturnType<typeof vi.fn>;
}

export function crearSuscripcion(clave = CLAVE_PUSH): SuscripcionSimulada {
  return {
    endpoint: ENDPOINT_PUSH,
    options: { applicationServerKey: claveAplicacion(clave).buffer },
    toJSON: function () {
      return { endpoint: ENDPOINT_PUSH, keys: { p256dh: 'clave-p256dh', auth: 'clave-auth' } };
    },
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

export type Trabajador = 'activo' | 'nunca' | Promise<void>;

export interface EntornoPush {
  permiso?: NotificationPermission;
  respuestaPermiso?: NotificationPermission;
  trabajador?: Trabajador;
  suscripcion?: SuscripcionSimulada | null;
  soportado?: boolean;
  seguro?: boolean;
  gesto?: boolean | null;
}

export interface NavegadorPushSimulado {
  notificacion: {
    permission: NotificationPermission;
    requestPermission: ReturnType<typeof vi.fn>;
  };
  pushManager: {
    getSubscription: ReturnType<typeof vi.fn>;
    subscribe: ReturnType<typeof vi.fn>;
  };
  activacion: { isActive: boolean };
}

export function instalarPush(entorno: EntornoPush = {}): NavegadorPushSimulado {
  const soportado = entorno.soportado ?? true;
  const notificacion = {
    permission: entorno.permiso ?? 'default',
    requestPermission: vi.fn(),
  };
  const pushManager = { getSubscription: vi.fn(), subscribe: vi.fn() };
  const activacion = { isActive: entorno.gesto ?? true };
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: entorno.seguro ?? true,
  });
  if (entorno.gesto === null) {
    Reflect.deleteProperty(navigator, 'userActivation');
  } else {
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: activacion });
  }
  if (!soportado) {
    return { notificacion, pushManager, activacion };
  }
  notificacion.requestPermission.mockImplementation(function () {
    const respuesta = entorno.respuestaPermiso ?? 'granted';
    notificacion.permission = respuesta;
    return Promise.resolve(respuesta);
  });
  pushManager.getSubscription.mockResolvedValue(entorno.suscripcion ?? null);
  pushManager.subscribe.mockResolvedValue(crearSuscripcion());
  vi.stubGlobal('Notification', notificacion);
  vi.stubGlobal('PushManager', function () {});
  const trabajador = entorno.trabajador ?? 'activo';
  const registro = { active: trabajador === 'activo' ? {} : null, pushManager };
  let listo: Promise<unknown>;
  if (trabajador === 'activo') {
    listo = Promise.resolve(registro);
  } else if (trabajador === 'nunca') {
    listo = new Promise(function () {});
  } else {
    listo = trabajador.then(function () {
      registro.active = {};
      return registro;
    });
  }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: vi.fn().mockResolvedValue(trabajador === 'nunca' ? undefined : registro),
      ready: listo,
    },
  });
  return { notificacion, pushManager, activacion };
}

export function desinstalarPush(): void {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(navigator, 'userActivation');
  Reflect.deleteProperty(window, 'isSecureContext');
}
