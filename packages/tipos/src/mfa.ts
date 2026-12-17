import type { AceptacionesAcceso, TextoLegal } from './cuentas.js';
import type { Permiso } from './permisos.js';
import type {
  ClaseUsuario,
  RespuestaEntradaCentral,
  RespuestaInicioSesion,
  UsuarioSesion,
} from './seguridad.js';

export const CABECERA_INGRESO_MFA = 'X-Almacenity-Mfa';
export const PERMISO_ADMINISTRADOR_TIENDA: Permiso = 'empleados.gestionar';

export function requiereMfa(clase: ClaseUsuario, permisos: readonly string[]): boolean {
  if (clase === 'dueno' || clase === 'desarrollador') {
    return true;
  }
  return clase === 'empleado' && permisos.includes(PERMISO_ADMINISTRADOR_TIENDA);
}

export type RequisitoIngresoMfa = 'enrolamiento' | 'verificacion';

export interface IngresoMfaPendiente {
  token: string;
  venceEn: string;
  requiere: RequisitoIngresoMfa;
}

export interface RespuestaIngresoMfaPendiente {
  mfa: IngresoMfaPendiente;
}

export type ResultadoInicioSesion = RespuestaInicioSesion | RespuestaIngresoMfaPendiente;

export interface RespuestaEntradaMfaPendiente {
  codigoEmpresa: string;
  mfa: IngresoMfaPendiente;
}

export type ResultadoEntradaCentral = RespuestaEntradaCentral | RespuestaEntradaMfaPendiente;

export interface EstadoIngresoMfa {
  requiere: RequisitoIngresoMfa;
  passkeys: number;
  totp: boolean;
  codigosRecuperacion: number;
  aceptaciones: TextoLegal[];
}

export type AccesoCompletado =
  | { metodo: 'central'; codigoEmpresa: string; venceEn: string }
  | { metodo: 'heredado'; tokenAcceso: string; usuario: UsuarioSesion };

export interface RespuestaAccesoMfa {
  acceso: AccesoCompletado;
  codigosRecuperacion: string[] | null;
}

export interface RegistroTotpCuenta {
  secreto: string;
  uri: string;
  codigoReemplazo?: string;
}

export interface SolicitudCodigoMfa {
  codigo: string;
}

export interface SolicitudCodigoIngresoMfa extends SolicitudCodigoMfa {
  aceptaciones?: AceptacionesAcceso;
}

export interface PasskeyCuentaResumen {
  id: number;
  creadaEn: string;
  ultimoUsoEn: string | null;
}

export interface EstadoMfaCuenta {
  requerido: boolean;
  passkeys: PasskeyCuentaResumen[];
  totp: boolean;
  codigosRecuperacionDisponibles: number;
  codigosRecuperacionDeshabilitados: boolean;
}

export type Reautenticacion =
  | { tipo: 'totp'; codigo: string }
  | { tipo: 'recuperacion'; codigo: string }
  | { tipo: 'passkey'; respuesta: Record<string, unknown> };

export interface SolicitudConReautenticacion {
  reautenticacion: Reautenticacion;
}
