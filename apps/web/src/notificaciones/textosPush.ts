import type { EstadoPush } from './push';

export type EstadoPushVisible = Exclude<EstadoPush, 'activo'>;

export const TEXTOS_ESTADO_PUSH: Record<EstadoPushVisible, string> = {
  'requiere-gesto':
    'Para recibir avisos en este dispositivo, el navegador necesita que confirmes el permiso.',
  bloqueado:
    'Las notificaciones están bloqueadas para este sitio. Para recibir avisos, permítelas en la configuración del navegador y recarga la página.',
  'no-soportado':
    'Este navegador no admite notificaciones. En iPhone, agrega Almacenity a la pantalla de inicio y ábrela desde allí.',
  inseguro: 'Las notificaciones solo funcionan con una conexión segura (HTTPS).',
  'sin-configurar': 'Las notificaciones no están configuradas en el servidor.',
  'sin-trabajador':
    'Las notificaciones no están disponibles en esta sesión. Recarga la página e intenta de nuevo.',
  error: 'No se pudieron activar las notificaciones en este dispositivo.',
};
