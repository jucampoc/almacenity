import type { AceptacionesAcceso } from './cuentas.js';
import type { EstadoMfaCuenta, Reautenticacion } from './mfa.js';

export const RUTA_RETORNO_GOOGLE_WEB = '/google';

export interface DisponibilidadGoogle {
  disponible: boolean;
}

export interface SolicitudEntradaGoogle {
  codigoEmpresa: string;
}

export interface SolicitudVinculoGoogle {
  contrasena: string;
  reautenticacion?: Reautenticacion;
}

export interface InicioGoogle {
  url: string;
  intento: string;
}

export interface SolicitudCompletarVinculoGoogle {
  intento: string;
}

export interface SolicitudCompletarEntradaGoogle extends SolicitudCompletarVinculoGoogle {
  codigoEmpresa: string;
  aceptaciones?: AceptacionesAcceso;
}

export interface EstadoVinculoGoogle {
  disponible: boolean;
  vinculadaEn: string | null;
  factores: EstadoMfaCuenta | null;
}

export interface RespuestaVinculoGoogle {
  mensaje: string;
}
