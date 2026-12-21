import {
  CABECERA_EMPRESA_PESTANA,
  type RespuestaCerrarOtras,
  type ResultadoEntradaCentral,
  type SesionPropia,
  type SolicitudEntradaCentral,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_SESIONES = '/seguridad/sesiones';

export const clavesSesiones = {
  propias: ['seguridad', 'sesiones'] as const,
};

export function entrarCentral(
  solicitud: SolicitudEntradaCentral,
): Promise<ResultadoEntradaCentral> {
  return solicitar<ResultadoEntradaCentral>('/seguridad/entrada', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function listarSesionesPropias(): Promise<SesionPropia[]> {
  return solicitar<SesionPropia[]>(RUTA_SESIONES);
}

export function cerrarSesionPropia(id: number): Promise<void> {
  return solicitar<void>(`${RUTA_SESIONES}/${id}/cerrar`, { metodo: 'POST' });
}

export function cerrarOtrasSesiones(): Promise<RespuestaCerrarOtras> {
  return solicitar<RespuestaCerrarOtras>(`${RUTA_SESIONES}/cerrar-otras`, { metodo: 'POST' });
}

export function cerrarSesionActual(codigoEmpresa: string): Promise<void> {
  return solicitar<void>(`${RUTA_SESIONES}/cerrar-actual`, {
    metodo: 'POST',
    sinSesion: true,
    cabeceras: { [CABECERA_EMPRESA_PESTANA]: codigoEmpresa },
  });
}
