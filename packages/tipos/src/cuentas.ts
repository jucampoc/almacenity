import type { IngresoMfaPendiente, Reautenticacion, ResultadoEntradaCentral } from './mfa.js';
import type { UsuarioResumen } from './seguridad.js';

export const FINALIDADES_ACEPTACION = ['terminos', 'aviso_tratamiento'] as const;

export type FinalidadAceptacion = (typeof FINALIDADES_ACEPTACION)[number];

export const RUTA_ACTIVAR_CUENTA = '/activar-cuenta';
export const RUTA_RESTABLECER_CONTRASENA = '/restablecer-contrasena';
export const RUTA_CONFIRMAR_CORREO = '/confirmar-correo';
export const PARAMETRO_EMPRESA_ENLACE = 'empresa';

export interface SolicitudInvitarUsuario {
  nombre: string;
  correo: string;
  telefono?: string;
  rolId: number;
}

export interface SolicitudInvitarEmpleado {
  nombre: string;
  correo: string;
  telefono?: string;
}

export interface SolicitudReenviarInvitacion {
  correo?: string;
}

export interface RespuestaInvitacion {
  usuario: UsuarioResumen;
  venceEn: string;
}

export interface RespuestaSolicitudEnviada {
  mensaje: string;
  codigoReemplazo?: string;
}

export interface TextoLegal {
  finalidad: FinalidadAceptacion;
  version: string;
  url: string;
}

export interface SolicitudEnlaceCuenta {
  codigoEmpresa: string;
  token: string;
}

export interface DatosActivacion {
  nombre: string;
  correo: string;
  requiereMfa: boolean;
  textos: TextoLegal[];
}

export interface AceptacionesActivacion {
  terminos: string;
  avisoTratamiento: string;
}

export type AceptacionesAcceso = Partial<AceptacionesActivacion>;

export const CODIGO_ACEPTACIONES_PENDIENTES = 'aceptaciones_pendientes';

export interface RespuestaAceptacionesPendientes {
  codigo: typeof CODIGO_ACEPTACIONES_PENDIENTES;
  textos: TextoLegal[];
}

export interface SolicitudActivarCuenta extends SolicitudEnlaceCuenta {
  nombre: string;
  contrasena: string;
  aceptaciones: AceptacionesActivacion;
}

export type ResultadoActivacion = ResultadoEntradaCentral;

export interface SolicitudRestablecimientoPropio {
  codigoEmpresa: string;
  correo: string;
}

export interface SolicitudCompletarRestablecimiento extends SolicitudEnlaceCuenta {
  contrasena: string;
}

export interface ResultadoRestablecimiento {
  codigoEmpresa: string;
  mfa: IngresoMfaPendiente | null;
}

export interface SolicitudCambioCorreo {
  correoNuevo: string;
  contrasena: string;
  reautenticacion?: Reautenticacion;
}
