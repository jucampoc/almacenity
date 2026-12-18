export const ESTADOS_OPERATIVOS_EMPRESA = ['activa', 'suspendida'] as const;

export type EstadoOperativoEmpresa = (typeof ESTADOS_OPERATIVOS_EMPRESA)[number];

export const SITUACIONES_SUSCRIPCION = [
  'con_suscripcion',
  'sin_suscripcion',
  'no_facturable',
] as const;

export type SituacionSuscripcion = (typeof SITUACIONES_SUSCRIPCION)[number];

export interface SuscripcionEmpresa {
  planId: number;
  plan: string;
  registradaEn: string;
}

export interface PlanPlataforma {
  id: number;
  nombre: string;
  precioMensualCop: number;
  limiteUsuarios: number;
  limiteProductosActivos: number;
  limiteAlmacenamientoBytes: number;
}

export interface SolicitudRegistrarSuscripcion {
  planId: number;
}

export interface ResultadoSuscripcionEmpresa {
  id: number;
  planId: number;
  registrada: boolean;
}

export const LONGITUD_NOMBRE_EMPRESA = 80;
export const LONGITUD_MOTIVO_ESTADO_EMPRESA = 500;

export interface EmpresaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
  interna: boolean;
  activa: boolean;
  estadoOperativo: EstadoOperativoEmpresa;
  versionEstado: number;
  situacionSuscripcion: SituacionSuscripcion;
  suscripcion: SuscripcionEmpresa | null;
  creadoEn: string;
}

export interface FiltroEmpresasPlataforma {
  nombre?: string;
  estado?: EstadoOperativoEmpresa;
  suscripcion?: SituacionSuscripcion;
}

export interface SolicitudCrearEmpresa {
  nombre: string;
  identificador: string;
  subdominio?: string;
}

export interface EmpresaCreadaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
}

export interface SolicitudEstadoEmpresa {
  motivo: string;
  versionEsperada: number;
  claveIdempotencia: string;
}

export interface ResultadoEstadoEmpresa {
  id: number;
  estadoOperativo: EstadoOperativoEmpresa;
  versionEstado: number;
  repetido: boolean;
}

export interface ResultadoSubdominioEmpresa {
  id: number;
  subdominio: string;
  cambiado: boolean;
}

export interface ResultadoCodigoEmpresa {
  id: number;
  codigoEmpresa: string;
  asignado: boolean;
}

export interface SolicitudInvitacionAdministrador {
  nombre: string;
  correo: string;
}
