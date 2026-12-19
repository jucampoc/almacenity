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

export interface LimitesContratados {
  limiteUsuarios: number;
  limiteProductosActivos: number;
  limiteAlmacenamientoBytes: number;
}

export interface SuscripcionEmpresa extends LimitesContratados {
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
  terminaEl: string | null;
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

export const TIPOS_CIERRE_SUSCRIPCION = ['reemplazo', 'terminacion'] as const;

export type TipoCierreSuscripcion = (typeof TIPOS_CIERRE_SUSCRIPCION)[number];

export const SENTIDOS_SALDO = ['a_favor', 'a_cargo'] as const;

export type SentidoSaldo = (typeof SENTIDOS_SALDO)[number];

export interface SaldoSuscripcion {
  id: number;
  sentido: SentidoSaldo;
  montoCop: number;
  motivo: string;
  registradoPor: string;
  registradoEn: string;
  anuladoPor: string | null;
  anuladoEn: string | null;
  motivoAnulacion: string | null;
  liquidadoPor: string | null;
  liquidadoEn: string | null;
  motivoLiquidacion: string | null;
}

export interface TerminacionSuscripcion {
  id: number;
  motivo: string;
  solicitadaPor: string;
  solicitadaEn: string;
  anuladaPor: string | null;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
}

export const TIPOS_AVISO_SUSCRIPCION = [
  'vencimiento',
  'inicio_gracia',
  'fin_gracia',
  'suspension',
  'pago_confirmado',
] as const;

export type TipoAvisoSuscripcion = (typeof TIPOS_AVISO_SUSCRIPCION)[number];

export const ESTADOS_AVISO_SUSCRIPCION = [
  'pendiente',
  'en_curso',
  'enviado',
  'no_entregado',
  'incierto',
  'descartado',
] as const;

export type EstadoAvisoSuscripcion = (typeof ESTADOS_AVISO_SUSCRIPCION)[number];

export interface AvisoSuscripcion {
  id: number;
  tipo: TipoAvisoSuscripcion;
  estado: EstadoAvisoSuscripcion;
  periodoDesde: string;
  creadoEn: string;
  resueltoEn: string | null;
}

export interface SuscripcionHistorial extends LimitesContratados {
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
  cerradaEl: string | null;
  tipoCierre: TipoCierreSuscripcion | null;
  cobros: CobroSuscripcion[];
  saldos: SaldoSuscripcion[];
  avisos: AvisoSuscripcion[];
  terminaciones: TerminacionSuscripcion[];
}

export interface AvisoSuscripcionPanel {
  tipo: Exclude<TipoAvisoSuscripcion, 'pago_confirmado'>;
  periodoDesde: string;
  graciaHasta: string;
}

export interface RespuestaAvisoSuscripcion {
  aviso: AvisoSuscripcionPanel | null;
}

export const CODIGO_CORREO_SIN_PROBAR = 'correo_sin_probar';

export interface EstadoCorreoCobros {
  canalConfigurado: boolean;
  reintentosConfigurados: boolean;
  confirmadaEn: string | null;
  confirmadaPor: string | null;
  habilitado: boolean;
}

export interface PruebaCorreoCobros {
  venceEn: string;
}

export interface SolicitudConfirmarPruebaCorreo {
  codigo: string;
}

export interface PlanPlataforma extends LimitesContratados {
  id: number;
  nombre: string;
  precioMensualCop: number;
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

export interface SolicitudTerminarSuscripcion {
  suscripcionId: number;
  motivo: string;
}

export interface ResultadoTerminacionSuscripcion {
  id: number;
  suscripcionId: number;
  cierraEl: string;
  cerrada: boolean;
}

export interface ResultadoAnulacionTerminacion {
  id: number;
  suscripcionId: number;
}

export interface SolicitudLiquidarSaldo {
  motivo: string;
}

export interface ResultadoLiquidacionSaldo {
  id: number;
  liquidado: boolean;
}

export interface SolicitudRegistrarSaldo {
  sentido: SentidoSaldo;
  montoCop: number;
  motivo: string;
  claveIdempotencia: string;
}

export interface ResultadoSaldoSuscripcion {
  id: number;
  repetido: boolean;
}

export interface SolicitudAnularSaldo {
  motivo: string;
}

export interface ResultadoAnulacionSaldo {
  id: number;
  anulado: boolean;
}

export interface PeriodoPorCobrar {
  suscripcionId: number;
  periodoDesde: string;
  periodoHasta: string;
  cicloNuevo: boolean;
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
  empresaSuspendida: boolean;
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
