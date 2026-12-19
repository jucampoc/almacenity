import type { RespuestaAvisoSuscripcion } from '@almacenity/tipos';
import { solicitar } from './cliente';

export function obtenerAvisoSuscripcion(): Promise<RespuestaAvisoSuscripcion> {
  return solicitar('/seguridad/aviso-suscripcion');
}
