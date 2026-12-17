import {
  CODIGO_ACEPTACIONES_PENDIENTES,
  type AceptacionesAcceso,
  type TextoLegal,
} from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';

export const MENSAJE_ACEPTACIONES_PENDIENTES =
  'Antes de entrar, revisa y acepta los textos vigentes de tu empresa.';

export function textosPendientesDe(error: unknown): TextoLegal[] | null {
  if (!(error instanceof ErrorApi) || error.estado !== 409) {
    return null;
  }
  const datos = error.datos as { codigo?: unknown; textos?: unknown } | null;
  if (datos?.codigo !== CODIGO_ACEPTACIONES_PENDIENTES || !Array.isArray(datos.textos)) {
    return null;
  }
  return datos.textos as TextoLegal[];
}

export function aceptacionesDe(textos: TextoLegal[]): AceptacionesAcceso {
  const aceptaciones: AceptacionesAcceso = {};
  for (const texto of textos) {
    if (texto.finalidad === 'terminos') {
      aceptaciones.terminos = texto.version;
    } else {
      aceptaciones.avisoTratamiento = texto.version;
    }
  }
  return aceptaciones;
}
