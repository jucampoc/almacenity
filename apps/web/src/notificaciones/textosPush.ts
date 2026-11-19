import { MENSAJE_SIN_CONFIGURAR, MENSAJE_SIN_TRABAJADOR, type EstadoPush } from './push';

export const TEXTOS_ESTADO_PUSH: Record<EstadoPush | 'cargando', string> = {
  cargando: 'Revisando las notificaciones de este dispositivo…',
  'no-soportado':
    'Este navegador no admite notificaciones. En iPhone, agrega Almacenity a la pantalla de inicio y ábrela desde allí.',
  inseguro: 'Las notificaciones solo funcionan con una conexión segura (HTTPS).',
  'sin-trabajador': MENSAJE_SIN_TRABAJADOR,
  'sin-configurar': MENSAJE_SIN_CONFIGURAR,
  bloqueado:
    'Las notificaciones están bloqueadas para este sitio. Permítelas en la configuración del navegador y vuelve a esta página.',
  inactivo:
    'Activa las notificaciones para recibir un aviso en este dispositivo cuando llegue un pedido.',
  activo: 'Recibirás un aviso en este dispositivo con cada pedido nuevo.',
};
