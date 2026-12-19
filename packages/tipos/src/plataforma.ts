export const ESTADOS_OPERATIVOS_EMPRESA = ['activa', 'suspendida'] as const;

export type EstadoOperativoEmpresa = (typeof ESTADOS_OPERATIVOS_EMPRESA)[number];

export const SITUACIONES_SUSCRIPCION = [
  'con_suscripcion',
  'sin_suscripcion',
  'no_facturable',
] as const;

export type SituacionSuscripcion = (typeof SITUACIONES_SUSCRIPCION)[number];

export const ESTADOS_COMERCIALES = ['al_dia', 'en_gracia', 'vencida'] as const;

export type EstadoComercial = (typeof ESTADOS_COMERCIALES)[number];

export const FILTROS_SUSCRIPCION = [...SITUACIONES_SUSCRIPCION, ...ESTADOS_COMERCIALES] as const;

export type FiltroSuscripcion = (typeof FILTROS_SUSCRIPCION)[number];

export interface SuscripcionEmpresa {
  id: number;
  planId: number;
  plan: string;
  precioPactadoCop: number;
  contratadaEl: string;
  registradaEn: string;
  estadoComercial: EstadoComercial;
  periodoPendienteDesde: string;
  periodoPendienteHasta: string;
  graciaHasta: string;
}

export interface CobroSuscripcion {
  id: number;
  periodoDesde: string;
  periodoHasta: string;
  montoCop: number;
  fechaPago: string;
  referencia: string;
  registradoPor: string;
  registradoEn: string;
  anuladoPor: string | null;
  anuladoEn: string | null;
  motivoAnulacion: string | null;
}

export interface SuscripcionHistorial {
  id: number;
  planId: number;
  plan: string;
  precioPactadoCop: number;
  contratadaEl: string;
  registradaPor: string;
  registradaEn: string;
  cerradaPor: string | null;
  cerradaEn: string | null;
  motivoCierre: string | null;
  cobros: CobroSuscripcion[];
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
  contratadaEl: string;
  precioEsperado: number;
}

export interface SolicitudReemplazarSuscripcion extends SolicitudRegistrarSuscripcion {
  suscripcionId: number;
  motivo: string;
}

export interface ResultadoReemplazoSuscripcion {
  id: number;
  planId: number;
}

export interface SolicitudRegistrarCobro {
  suscripcionId: number;
  periodoDesde: string;
  montoCop: number;
  fechaPago: string;
  referencia: string;
  claveIdempotencia: string;
}

export interface ResultadoCobroSuscripcion {
  id: number;
  repetido: boolean;
  empresaReactivada: boolean;
}

export interface SolicitudAnularCobro {
  motivo: string;
}

export interface ResultadoAnulacionCobro {
  id: number;
  anulado: boolean;
}

export interface ResultadoSuscripcionEmpresa {
  id: number;
  planId: number;
  registrada: boolean;
}

export const LONGITUD_NOMBRE_EMPRESA = 80;
export const LONGITUD_MOTIVO_ESTADO_EMPRESA = 500;
export const LONGITUD_MOTIVO_SUSCRIPCION = 500;
export const LONGITUD_REFERENCIA_COBRO = 120;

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
  suspendidaPorImpago: boolean;
  situacionSuscripcion: SituacionSuscripcion;
  suscripcion: SuscripcionEmpresa | null;
  creadoEn: string;
}

export interface FiltroEmpresasPlataforma {
  nombre?: string;
  estado?: EstadoOperativoEmpresa;
  suscripcion?: FiltroSuscripcion;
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
