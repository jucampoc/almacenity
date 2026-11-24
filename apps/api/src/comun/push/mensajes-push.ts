export const MENSAJE_PUSH_NO_CONFIGURADO =
  'Las notificaciones no están configuradas en el servidor';

export const MENSAJE_SUSCRIPCION_AJENA =
  'Este dispositivo ya recibe notificaciones de otra cuenta. Desactívalas allí antes de activarlas aquí.';

export const MENSAJES_SUSCRIPCION_PUSH = {
  endpointObligatorio: 'El endpoint de la suscripción es obligatorio',
  endpointTexto: 'El endpoint de la suscripción debe ser un texto',
  endpointLongitud: 'El endpoint de la suscripción no puede superar 2048 caracteres',
  endpointServicio: 'El endpoint debe ser una dirección https de un servicio de notificaciones',
  p256dhObligatoria: 'La clave p256dh es obligatoria',
  p256dhFormato: 'La clave p256dh no tiene un formato válido',
  authObligatoria: 'La clave auth es obligatoria',
  authFormato: 'La clave auth no tiene un formato válido',
};
