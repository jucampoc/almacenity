import { CODIGO_MAXIMO_SESIONES } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';

export function esMaximoSesiones(error: unknown): boolean {
  if (!(error instanceof ErrorApi) || error.estado !== 409) {
    return false;
  }
  const datos = error.datos;
  return (
    datos !== null &&
    typeof datos === 'object' &&
    (datos as Record<string, unknown>).codigo === CODIGO_MAXIMO_SESIONES
  );
}
