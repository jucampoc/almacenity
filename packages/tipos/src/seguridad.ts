import type { AceptacionesAcceso } from './cuentas.js';
export const CODIGO_EMPRESA_SUSPENDIDA = 'EMPRESA_SUSPENDIDA';
export const MENSAJE_EMPRESA_SUSPENDIDA =
  'La empresa está suspendida. Solo el Administrador de la empresa puede consultar la información, sin hacer cambios.';

export const CLASES_USUARIO = ['desarrollador', 'dueno', 'empleado', 'cliente'] as const;

export type ClaseUsuario = (typeof CLASES_USUARIO)[number];

export interface RolAsignado {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
}

export interface UsuarioSesion {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
}

export interface PerfilUsuario extends UsuarioSesion {
  permisos: string[];
  rolAsignado: RolAsignado | null;
  empresaSuspendida?: boolean;
}

export interface PerfilPropio extends PerfilUsuario {
  identificadorEmpresa?: string;
  nombreUsuario?: string | null;
  telefono: string | null;
  correo: string | null;
  correoVerificado: boolean;
}

export interface SolicitudActualizarPerfil {
  telefono?: string;
}

export interface SolicitudCambiarContrasena {
  contrasenaActual: string;
  contrasenaNueva: string;
}

export interface IdentidadAutenticada {
  sub: number;
  nombre: string;
  empresaId: number;
}

export const CABECERA_EMPRESA_PESTANA = 'X-Almacenity-Empresa';
export const CODIGO_MAXIMO_SESIONES = 'maximo_sesiones';

export interface SolicitudEntradaCentral {
  codigoEmpresa?: string;
  identificador?: string;
  /** Compatibilidad de clientes existentes; correo sigue siendo un identificador válido. */
  correo?: string;
  contrasena: string;
  aceptaciones?: AceptacionesAcceso;
}

export interface RespuestaEntradaCentral {
  codigoEmpresa: string;
  venceEn: string;
}

export interface SesionPropia {
  id: number;
  descripcion: string | null;
  creadaEn: string;
  ultimaActividadEn: string;
  venceEn: string;
  actual: boolean;
}

export interface RespuestaCerrarOtras {
  cerradas: number;
}

export interface UsuarioResumen {
  id: number;
  nombre: string;
  telefono: string | null;
  correo: string | null;
  nombreUsuario?: string | null;
  correoVerificado: boolean;
  clase: ClaseUsuario;
  rolAsignado: RolAsignado | null;
  activo: boolean;
  creadoEn: string;
}

export interface FiltroUsuarios {
  busqueda?: string;
  rolId?: number;
}

export interface SolicitudActualizarUsuario {
  nombre?: string;
  rolId?: number;
  activo?: boolean;
}

export interface FiltroEmpleados {
  busqueda?: string;
}

export interface SolicitudActualizarEmpleado {
  nombre?: string;
  activo?: boolean;
}

export interface RespuestaVerificacionCorreo {
  verificado: boolean;
}
