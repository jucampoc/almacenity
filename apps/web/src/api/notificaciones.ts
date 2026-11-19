import type {
  ConfiguracionPush,
  SolicitudEliminarSuscripcionPush,
  SolicitudGuardarSuscripcionPush,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_PUSH = '/push';
const RUTA_SUSCRIPCION = `${RUTA_PUSH}/suscripcion`;

export function obtenerConfiguracionPush(): Promise<ConfiguracionPush> {
  return solicitar<ConfiguracionPush>(`${RUTA_PUSH}/configuracion`);
}

export function guardarSuscripcionPush(solicitud: SolicitudGuardarSuscripcionPush): Promise<void> {
  return solicitar<void>(RUTA_SUSCRIPCION, { metodo: 'PUT', cuerpo: solicitud });
}

export function eliminarSuscripcionPush(
  solicitud: SolicitudEliminarSuscripcionPush,
): Promise<void> {
  return solicitar<void>(RUTA_SUSCRIPCION, { metodo: 'DELETE', cuerpo: solicitud });
}

export async function eliminarSuscripcionConToken(
  token: string,
  solicitud: SolicitudEliminarSuscripcionPush,
): Promise<void> {
  await fetch(`/api${RUTA_SUSCRIPCION}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(solicitud),
  });
}
