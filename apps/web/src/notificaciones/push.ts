import type { SolicitudGuardarSuscripcionPush } from '@almacenity/tipos';
import {
  eliminarSuscripcionDeEmpresa,
  guardarSuscripcionPush,
  obtenerConfiguracionPush,
} from '../api/notificaciones';

export type EstadoPush =
  | 'no-soportado'
  | 'inseguro'
  | 'sin-trabajador'
  | 'sin-configurar'
  | 'bloqueado'
  | 'requiere-gesto'
  | 'error'
  | 'activo';

export class EvaluacionCancelada extends Error {
  constructor() {
    super('La evaluación de notificaciones ya no corresponde a la sesión actual');
    this.name = 'EvaluacionCancelada';
  }
}

interface OpcionesEvaluacion {
  interactivo: boolean;
  vigente: () => boolean;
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

function comprobar(vigente: () => boolean) {
  if (!vigente()) {
    throw new EvaluacionCancelada();
  }
}

function gestoVigente(): boolean {
  return 'userActivation' in navigator ? navigator.userActivation.isActive : true;
}

async function solicitarPermiso(): Promise<NotificationPermission> {
  try {
    return await Notification.requestPermission();
  } catch {
    return 'default';
  }
}

function estadoSinSoporte(): EstadoPush {
  return window.isSecureContext === false ? 'inseguro' : 'no-soportado';
}

async function suscribir(
  registro: ServiceWorkerRegistration,
  clave: Uint8Array<ArrayBuffer>,
  vigente: () => boolean,
): Promise<EstadoPush> {
  let suscripcion = await registro.pushManager.getSubscription();
  comprobar(vigente);
  if (suscripcion && !mismaClave(suscripcion, clave)) {
    await suscripcion.unsubscribe();
    suscripcion = null;
  }
  let nueva = false;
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
    nueva = true;
    comprobar(vigente);
  }
  try {
    await guardarSuscripcionPush(datosSuscripcion(suscripcion));
  } catch (error) {
    if (nueva) {
      await suscripcion.unsubscribe().catch(function () {
        return false;
      });
    }
    throw error;
  }
  return 'activo';
}

export async function evaluarPush({
  interactivo,
  vigente,
}: OpcionesEvaluacion): Promise<EstadoPush> {
  if (!soportaPush()) {
    return estadoSinSoporte();
  }
  const [configuracion, registro] = await Promise.all([
    obtenerConfiguracionPush(),
    registroListo(),
  ]);
  comprobar(vigente);
  if (!configuracion.clavePublica) {
    return 'sin-configurar';
  }
  if (!registro) {
    return 'sin-trabajador';
  }
  let permiso = Notification.permission;
  if (permiso === 'default') {
    if (!interactivo || !gestoVigente()) {
      return 'requiere-gesto';
    }
    permiso = await solicitarPermiso();
    comprobar(vigente);
  }
  if (permiso === 'denied') {
    return 'bloqueado';
  }
  if (permiso !== 'granted') {
    return 'requiere-gesto';
  }
  return suscribir(registro, claveAplicacion(configuracion.clavePublica), vigente);
}

export async function activarPushDesdeGesto(vigente: () => boolean): Promise<EstadoPush> {
  if (!soportaPush()) {
    return estadoSinSoporte();
  }
  const permiso =
    Notification.permission === 'default' ? await solicitarPermiso() : Notification.permission;
  comprobar(vigente);
  if (permiso === 'denied') {
    return 'bloqueado';
  }
  if (permiso !== 'granted') {
    return 'requiere-gesto';
  }
  return evaluarPush({ interactivo: false, vigente });
}

export async function retirarPushDelDispositivo(codigoEmpresa: string | null): Promise<void> {
  if (!soportaPush()) {
    return;
  }
  try {
    const suscripcion = await suscripcionActual();
    if (!suscripcion) {
      return;
    }
    if (codigoEmpresa) {
      await eliminarSuscripcionDeEmpresa(codigoEmpresa, { endpoint: suscripcion.endpoint }).catch(
        function () {},
      );
    }
    await suscripcion.unsubscribe();
  } catch {
    return;
  }
}
