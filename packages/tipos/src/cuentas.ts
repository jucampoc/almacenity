import type {
  EstadoMfaCuenta,
  IngresoMfaPendiente,
  Reautenticacion,
  ResultadoEntradaCentral,
} from './mfa.js';
import type { ClaseUsuario } from './seguridad.js';

export const FINALIDADES_ACEPTACION = ['terminos', 'aviso_tratamiento'] as const;

export type FinalidadAceptacion = (typeof FINALIDADES_ACEPTACION)[number];

export const RUTA_ACTIVAR_CUENTA = '/activar-cuenta';
export const RUTA_RESTABLECER_CONTRASENA = '/restablecer-contrasena';
export const RUTA_CONFIRMAR_CORREO = '/confirmar-correo';
export const RUTA_COMPLETAR_RECUPERACION = '/completar-recuperacion';
export const PARAMETRO_EMPRESA_ENLACE = 'empresa';

export interface SolicitudInvitarUsuario {
  nombre: string;
  correo: string;
  telefono?: string;
  rolId: number;
}

export interface SolicitudCrearUsuarioConCredenciales {
  nombre: string;
  nombreUsuario: string;
  contrasena: string;
  correo?: string;
  telefono?: string;
  rolId: number;
}

export type SolicitudCrearEmpleadoConCredenciales = Omit<
  SolicitudCrearUsuarioConCredenciales,
  'rolId'
>;

export function normalizarNombreUsuarioCuenta(valor: string): string | null {
  const nombre = valor.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(nombre) ? nombre : null;
}

export interface SolicitudInvitarEmpleado {
  nombre: string;
  correo: string;
  telefono?: string;
}

export const ESTADOS_SOLICITUD_INVITACION = [
  'solicitada',
  'vencida',
  'anulada',
  'corregida',
] as const;

export type EstadoSolicitudInvitacion = (typeof ESTADOS_SOLICITUD_INVITACION)[number];

export interface SolicitudInvitacionResumen {
  id: string;
  nombre: string;
  correo: string;
  rol: { id: number; nombre: string; clase: ClaseUsuario } | null;
  solicitadaPor: string | null;
  solicitadaEn: string;
  venceEn: string;
  reintentos: number;
  estado: EstadoSolicitudInvitacion;
}

export interface PaginaSolicitudesInvitacion {
  solicitudes: SolicitudInvitacionResumen[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface FiltroSolicitudesInvitacion {
  pagina?: number;
}

export type SolicitudCorregirInvitacion = SolicitudInvitarEmpleado & { rolId?: number };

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
  identificadorEmpresa: string;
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
  nombreUsuario: string;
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

export type SolicitudRecuperacionCuenta = SolicitudRestablecimientoPropio;

export interface SolicitudConfirmarRecuperacion extends SolicitudRecuperacionCuenta {
  codigo: string;
  codigoGuardado?: string;
}

export const CODIGO_GUARDADO_REQUERIDO = 'codigo_guardado_requerido';

export interface RespuestaCodigoGuardadoRequerido {
  codigo: typeof CODIGO_GUARDADO_REQUERIDO;
  message: string;
}

export interface ResultadoRecuperacionCuenta extends ResultadoRestablecimiento {
  correoAcceso: string;
}

export interface SolicitudCambioCorreo {
  correoNuevo: string;
  contrasena: string;
  reautenticacion?: Reautenticacion;
}

export const MAXIMO_CORREOS_RECUPERACION = 2;
export const HORAS_ESPERA_CORREO_RECUPERACION = 24;

export function admiteCorreosRecuperacion(clase: ClaseUsuario): boolean {
  return clase === 'dueno' || clase === 'empleado';
}

export type SituacionCorreoRecuperacion = 'en_espera' | 'disponible' | 'saliente';

export type ImpedimentoIndependencia =
  'sin_dominio_verificado' | 'dominio_no_admitido' | 'dominio_corporativo';

export interface CorreoRecuperacion {
  id: number;
  correo: string;
  situacion: SituacionCorreoRecuperacion;
  verificadoEn: string;
  disponibleDesde: string;
  vigenteHasta: string | null;
  impedimento: ImpedimentoIndependencia | null;
}

export interface CorreoRecuperacionPendiente {
  correo: string;
  reemplazaId: number | null;
  venceEn: string;
}

export interface EstadoCorreosRecuperacion {
  correos: CorreoRecuperacion[];
  pendiente: CorreoRecuperacionPendiente | null;
  factores: EstadoMfaCuenta | null;
  administradorUnico: { recuperacionPendiente: boolean } | null;
}

export interface SolicitudCorreoRecuperacion {
  correo: string;
  reemplazaId?: number;
  contrasena: string;
  reautenticacion?: Reautenticacion;
}

export interface SolicitudConfirmarCorreoRecuperacion {
  codigo: string;
}
