import type { SolicitudGuardarSuscripcionPush } from '@almacenity/tipos';
import {
  eliminarSuscripcionConToken,
  eliminarSuscripcionPush,
  guardarSuscripcionPush,
  obtenerConfiguracionPush,
} from '../api/notificaciones';

export type EstadoPush =
  | 'no-soportado'
  | 'inseguro'
  | 'sin-trabajador'
  | 'sin-configurar'
  | 'bloqueado'
  | 'inactivo'
  | 'activo';

export type ResultadoActivacion = 'activo' | 'bloqueado' | 'sin-permiso';

export const MENSAJE_SIN_TRABAJADOR =
  'Las notificaciones no están disponibles en esta sesión. Recarga la página e intenta de nuevo.';
export const MENSAJE_SIN_CONFIGURAR = 'Las notificaciones no están configuradas en el servidor.';

export class ErrorPush extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorPush';
  }
}

export function soportaPush(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function claveAplicacion(base64url: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4);
  const binario = atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let indice = 0; indice < binario.length; indice += 1) {
    bytes[indice] = binario.charCodeAt(indice);
  }
  return bytes;
}

function mismaClave(suscripcion: PushSubscription, clave: Uint8Array): boolean {
  const actual = suscripcion.options.applicationServerKey;
  if (!actual) {
    return false;
  }
  const bytes = new Uint8Array(actual);
  return (
    bytes.length === clave.length &&
    bytes.every(function (valor, indice) {
      return valor === clave[indice];
    })
  );
}

export function datosSuscripcion(suscripcion: PushSubscription): SolicitudGuardarSuscripcionPush {
  const json = suscripcion.toJSON();
  return {
    endpoint: suscripcion.endpoint,
    p256dh: json.keys?.p256dh ?? '',
    auth: json.keys?.auth ?? '',
  };
}

export const ESPERA_TRABAJADOR_MS = 5000;

async function registroActual(): Promise<ServiceWorkerRegistration | undefined> {
  return navigator.serviceWorker.getRegistration();
}

async function registroListo(): Promise<ServiceWorkerRegistration | undefined> {
  const registro = await registroActual();
  if (registro?.active) {
    return registro;
  }
  let temporizador: number | undefined;
  const limite = new Promise<undefined>(function (resolver) {
    temporizador = window.setTimeout(resolver, ESPERA_TRABAJADOR_MS);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, limite]);
  } finally {
    window.clearTimeout(temporizador);
  }
}

async function suscripcionActual(): Promise<PushSubscription | null> {
  const registro = await registroActual();
  return registro ? registro.pushManager.getSubscription() : null;
}

export async function consultarEstadoPush(): Promise<EstadoPush> {
  if (!soportaPush()) {
    return window.isSecureContext === false ? 'inseguro' : 'no-soportado';
  }
  if (Notification.permission === 'denied') {
    return 'bloqueado';
  }
  const registro = await registroListo();
  if (!registro) {
    return 'sin-trabajador';
  }
  const { clavePublica } = await obtenerConfiguracionPush();
  if (!clavePublica) {
    return 'sin-configurar';
  }
  const suscripcion = await registro.pushManager.getSubscription();
  if (!suscripcion || Notification.permission !== 'granted') {
    return 'inactivo';
  }
  if (!mismaClave(suscripcion, claveAplicacion(clavePublica))) {
    await suscripcion.unsubscribe();
    return 'inactivo';
  }
  await guardarSuscripcionPush(datosSuscripcion(suscripcion));
  return 'activo';
}

export async function activarPush(): Promise<ResultadoActivacion> {
  const permiso = await Notification.requestPermission();
  if (permiso === 'denied') {
    return 'bloqueado';
  }
  if (permiso !== 'granted') {
    return 'sin-permiso';
  }
  const registro = await registroListo();
  if (!registro) {
    throw new ErrorPush(MENSAJE_SIN_TRABAJADOR);
  }
  const { clavePublica } = await obtenerConfiguracionPush();
  if (!clavePublica) {
    throw new ErrorPush(MENSAJE_SIN_CONFIGURAR);
  }
  const clave = claveAplicacion(clavePublica);
  let suscripcion = await registro.pushManager.getSubscription();
  if (suscripcion && !mismaClave(suscripcion, clave)) {
    await suscripcion.unsubscribe();
    suscripcion = null;
  }
  if (!suscripcion) {
    try {
      suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: clave,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        return 'bloqueado';
      }
      throw error;
    }
  }
  try {
    await guardarSuscripcionPush(datosSuscripcion(suscripcion));
  } catch (error) {
    await suscripcion.unsubscribe();
    throw error;
  }
  return 'activo';
}

export async function desactivarPush(): Promise<void> {
  const suscripcion = await suscripcionActual();
  if (!suscripcion) {
    return;
  }
  try {
    await eliminarSuscripcionPush({ endpoint: suscripcion.endpoint });
  } finally {
    await suscripcion.unsubscribe();
  }
}

export async function retirarPushDelDispositivo(token: string | null): Promise<void> {
  if (!soportaPush()) {
    return;
  }
  try {
    const suscripcion = await suscripcionActual();
    if (!suscripcion) {
      return;
    }
    if (token) {
      await eliminarSuscripcionConToken(token, { endpoint: suscripcion.endpoint }).catch(
        function () {},
      );
    }
    await suscripcion.unsubscribe();
  } catch {
    return;
  }
}
