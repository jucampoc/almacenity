import type { NotificacionPush } from '@almacenity/tipos';

export const MENSAJE_ABRIR_RUTA = 'almacenity:abrir-ruta';
export const RUTA_POR_DEFECTO = '/pedidos';
const ICONO = '/pwa-192x192.png';
const INSIGNIA = '/pwa-64x64.png';

export const NOTIFICACION_GENERICA: NotificacionPush = {
  titulo: 'Almacenity',
  cuerpo: 'Tienes una notificación nueva',
  url: RUTA_POR_DEFECTO,
  etiqueta: 'almacenity',
};

export interface MensajeAbrirRuta {
  tipo: typeof MENSAJE_ABRIR_RUTA;
  url: string;
}

export interface OpcionesNotificacion {
  body: string;
  tag: string;
  icon: string;
  badge: string;
  data: { url: string };
}

export interface RegistroTrabajador {
  showNotification(titulo: string, opciones: OpcionesNotificacion): Promise<void>;
}

export interface VentanaCliente {
  focus(): Promise<unknown>;
  postMessage(mensaje: MensajeAbrirRuta): void;
}

export interface ClientesTrabajador {
  matchAll(opciones: { type: 'window'; includeUncontrolled: boolean }): Promise<VentanaCliente[]>;
  openWindow(url: string): Promise<unknown>;
}

export interface DatosPush {
  json(): unknown;
}

export interface EventoExtensible {
  waitUntil(promesa: Promise<unknown>): void;
}

export interface EventoPush extends EventoExtensible {
  data: DatosPush | null;
}

export interface EventoClicNotificacion extends EventoExtensible {
  notification: { data: unknown; close(): void };
}

function esTexto(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.length > 0;
}

export function rutaSegura(valor: unknown): string {
  return typeof valor === 'string' && valor.startsWith('/') && !valor.startsWith('//')
    ? valor
    : RUTA_POR_DEFECTO;
}

export function leerNotificacion(datos: DatosPush | null): NotificacionPush {
  let carga: unknown;
  try {
    carga = datos?.json();
  } catch {
    return NOTIFICACION_GENERICA;
  }
  if (carga === null || typeof carga !== 'object') {
    return NOTIFICACION_GENERICA;
  }
  const valores = carga as Record<string, unknown>;
  if (!esTexto(valores.titulo) || !esTexto(valores.cuerpo)) {
    return NOTIFICACION_GENERICA;
  }
  return {
    titulo: valores.titulo,
    cuerpo: valores.cuerpo,
    url: rutaSegura(valores.url),
    etiqueta: esTexto(valores.etiqueta) ? valores.etiqueta : NOTIFICACION_GENERICA.etiqueta,
  };
}

export function mostrarNotificacion(
  registro: RegistroTrabajador,
  datos: DatosPush | null,
): Promise<void> {
  const notificacion = leerNotificacion(datos);
  return registro.showNotification(notificacion.titulo, {
    body: notificacion.cuerpo,
    tag: notificacion.etiqueta,
    icon: ICONO,
    badge: INSIGNIA,
    data: { url: notificacion.url },
  });
}

export function rutaDeNotificacion(datos: unknown): string {
  return rutaSegura(
    datos !== null && typeof datos === 'object' ? (datos as Record<string, unknown>).url : null,
  );
}

export async function abrirRuta(clientes: ClientesTrabajador, url: string): Promise<void> {
  const ventanas = await clientes.matchAll({ type: 'window', includeUncontrolled: true });
  const ventana = ventanas[0];
  if (ventana) {
    await ventana.focus();
    ventana.postMessage({ tipo: MENSAJE_ABRIR_RUTA, url });
    return;
  }
  await clientes.openWindow(url);
}

export function alRecibirPush(registro: RegistroTrabajador, evento: EventoPush): void {
  evento.waitUntil(mostrarNotificacion(registro, evento.data));
}

export function alTocarNotificacion(
  clientes: ClientesTrabajador,
  evento: EventoClicNotificacion,
): void {
  evento.notification.close();
  evento.waitUntil(abrirRuta(clientes, rutaDeNotificacion(evento.notification.data)));
}

export function rutaDeMensaje(mensaje: unknown): string | null {
  if (mensaje === null || typeof mensaje !== 'object') {
    return null;
  }
  const valores = mensaje as Record<string, unknown>;
  return valores.tipo === MENSAJE_ABRIR_RUTA ? rutaSegura(valores.url) : null;
}
