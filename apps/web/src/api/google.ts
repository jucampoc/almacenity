import type {
  DisponibilidadGoogle,
  EstadoVinculoGoogle,
  InicioGoogle,
  RespuestaVinculoGoogle,
  ResultadoEntradaCentral,
  SolicitudCompletarEntradaGoogle,
  SolicitudVinculoGoogle,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_GOOGLE = '/seguridad/google';

export const clavesGoogle = {
  disponibilidad: ['seguridad', 'google', 'disponibilidad'] as const,
  estado: ['seguridad', 'google', 'estado'] as const,
};

export function consultarDisponibilidadGoogle(): Promise<DisponibilidadGoogle> {
  return solicitar<DisponibilidadGoogle>(`${RUTA_GOOGLE}/disponibilidad`, { sinSesion: true });
}

export function iniciarEntradaGoogle(codigoEmpresa: string): Promise<InicioGoogle> {
  return solicitar<InicioGoogle>(`${RUTA_GOOGLE}/entrada`, {
    metodo: 'POST',
    cuerpo: { codigoEmpresa },
    sinSesion: true,
  });
}

export function iniciarRegistroGoogle(): Promise<InicioGoogle> {
  return solicitar<InicioGoogle>(`${RUTA_GOOGLE}/registro`, {
    metodo: 'POST',
    sinSesion: true,
  });
}

export function completarEntradaGoogle(
  solicitud: SolicitudCompletarEntradaGoogle,
): Promise<ResultadoEntradaCentral> {
  return solicitar<ResultadoEntradaCentral>(`${RUTA_GOOGLE}/entrada/completar`, {
    metodo: 'POST',
    cuerpo: solicitud,
    sinSesion: true,
  });
}

export function obtenerVinculoGoogle(): Promise<EstadoVinculoGoogle> {
  return solicitar<EstadoVinculoGoogle>(RUTA_GOOGLE);
}

export function iniciarVinculoGoogle(solicitud: SolicitudVinculoGoogle): Promise<InicioGoogle> {
  return solicitar<InicioGoogle>(`${RUTA_GOOGLE}/vinculo`, { metodo: 'POST', cuerpo: solicitud });
}

export function desvincularGoogle(
  solicitud: SolicitudVinculoGoogle,
): Promise<RespuestaVinculoGoogle> {
  return solicitar<RespuestaVinculoGoogle>(`${RUTA_GOOGLE}/desvinculo`, {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function completarVinculoGoogle(intento: string): Promise<RespuestaVinculoGoogle> {
  return solicitar<RespuestaVinculoGoogle>(`${RUTA_GOOGLE}/vinculo/completar`, {
    metodo: 'POST',
    cuerpo: { intento },
  });
}
