import type { Permiso } from './permisos.js';

export interface ConfiguracionPush {
  clavePublica: string | null;
}

export interface SolicitudGuardarSuscripcionPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SolicitudEliminarSuscripcionPush {
  endpoint: string;
}

export interface NotificacionPush {
  titulo: string;
  cuerpo: string;
  url: string;
  etiqueta: string;
}

export interface ResumenPedidosPendientes {
  pendientes: number;
}

export const EVENTOS_TIEMPO_REAL = ['conectado', 'pedidos', 'latido'] as const;

export type EventoTiempoReal = (typeof EVENTOS_TIEMPO_REAL)[number];

export const PERMISO_AVISOS_PEDIDOS: Permiso = 'pedidos.ver_todos';

export const PERMISO_AVISOS_EMPAQUE: Permiso = 'empaque.gestionar';

export const PERMISOS_SUSCRIPCION_PUSH: Permiso[] = [
  PERMISO_AVISOS_PEDIDOS,
  PERMISO_AVISOS_EMPAQUE,
];
