import type { PlanCuotasCobro } from './ventas.js';

export interface FacturaPorCobrar {
  numero: number;
  fecha: string;
  fechaVencimiento: string | null;
  total: number;
  saldo: number;
  cliente: { id: number; nombre: string };
  pedido: { numero: number };
  pagosPendientes: number;
  disponible: number;
}

export interface PagoDeCobro {
  id: number;
  monto: number;
  medio: MedioPago;
  fecha: string;
  estado: EstadoPagoRegistrado;
  recibidoPor: { id: number; nombre: string };
  nota: string | null;
  motivo: string | null;
}

export interface CobroFactura extends FacturaPorCobrar {
  totalAbonado: number;
  pagos: PagoDeCobro[];
  planCuotas: PlanCuotasCobro | null;
}

export interface FacturaPorCobrarListada extends FacturaPorCobrar {
  totalAbonado: number;
  puedeRegistrarCobro: boolean;
}

export interface FiltroFacturasPorCobrar {
  pagina?: number;
  porPagina?: number;
  busqueda?: string;
}

export type FiltroFacturasCompletadas = FiltroFacturasPorCobrar;

export interface FacturaCompletada {
  numero: number;
  fecha: string;
  total: number;
  totalAbonado: number;
  cliente: { id: number; nombre: string };
  pedido: { numero: number };
}

export interface ResumenFacturasCompletadas {
  totalAbonado: number;
}

export interface PaginaFacturasCompletadas {
  facturas: FacturaCompletada[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
  resumen: ResumenFacturasCompletadas;
}

export interface FiltroHistorialCobros extends FiltroFacturasPorCobrar {
  medio?: MedioPago;
  estado?: EstadoPagoRegistrado;
}

export interface PagoHistorialCobro {
  id: number;
  monto: number;
  medio: MedioPago;
  fecha: string;
  nota: string | null;
  motivo: string | null;
  estado: EstadoPagoRegistrado;
  factura: { numero: number };
  pedido: { numero: number };
  cliente: { id: number; nombre: string };
  recibidoPor: { id: number; nombre: string };
}

export interface PaginaHistorialCobros {
  pagos: PagoHistorialCobro[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface ResumenFacturasPorCobrar {
  totalPorCobrar: number;
  antiguedadPromedioDias: number | null;
}

export interface PaginaFacturasPorCobrar {
  facturas: FacturaPorCobrarListada[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
  resumen: ResumenFacturasPorCobrar;
}

export const MEDIOS_PAGO = ['efectivo', 'transferencia'] as const;

export type MedioPago = (typeof MEDIOS_PAGO)[number];

export interface SolicitudRegistrarPago {
  monto: number;
  medio: MedioPago;
  claveIdempotencia: string;
  nota?: string | null;
  motivo?: string | null;
}

export interface PagoRegistrado {
  id: number;
  monto: number;
  medio: MedioPago;
  confirmado: boolean;
  fecha: string;
  motivo: string | null;
}

export interface RespuestaRegistrarPago {
  pago: PagoRegistrado;
  factura: FacturaPorCobrar;
}

export interface TransferenciaPendiente {
  id: number;
  monto: number;
  fecha: string;
  recibidoPor: { id: number; nombre: string };
  factura: { numero: number; saldo: number };
  pedido: { numero: number };
  cliente: { nombre: string };
}

export interface FiltroTransferenciasPendientes {
  pagina?: number;
  porPagina?: number;
}

export interface PaginaTransferenciasPendientes {
  transferencias: TransferenciaPendiente[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface RespuestaConfirmarTransferencia {
  pago: { id: number; monto: number; confirmado: boolean };
  factura: { numero: number; saldo: number; estado: 'pendiente' | 'pagada' | 'anulada' };
}

export interface PagoEfectivoPendiente {
  id: number;
  monto: number;
  fecha: string;
  factura: { numero: number };
  pedido: { numero: number };
  cliente: { nombre: string };
}

export interface EfectivoPendienteRepartidor {
  repartidor: { id: number; nombre: string };
  montoEsperado: number;
  cantidadPagos: number;
  pagos: PagoEfectivoPendiente[];
}

export interface EfectivoPendiente {
  repartidores: EfectivoPendienteRepartidor[];
}

export interface SolicitudRegistrarCuadre {
  repartidorId: number;
  montoEntregado: number;
}

export interface CuadreRegistrado {
  id: number;
  fecha: string;
  repartidor: { id: number; nombre: string };
  montoEsperado: number;
  montoEntregado: number;
  diferencia: number;
  cantidadPagos: number;
  facturas: { numero: number; saldo: number; estado: 'pendiente' | 'pagada' | 'anulada' }[];
}

export interface ResumenCuadre {
  id: number;
  fecha: string;
  repartidor: { id: number; nombre: string };
  recibidoPor: { id: number; nombre: string };
  montoEsperado: number;
  montoEntregado: number;
  diferencia: number;
  cantidadPagos: number;
}

export interface FiltroCuadres {
  repartidorId?: number;
  desde?: string;
  hasta?: string;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaCuadres {
  cuadres: ResumenCuadre[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface PagoDeCuadre {
  id: number;
  monto: number;
  fecha: string;
  factura: { numero: number };
  pedido: { numero: number };
  cliente: { id: number; nombre: string };
  recibidoPor: { id: number; nombre: string };
  excepcion: ResumenExcepcionPago | null;
}

export interface DetalleCuadre extends ResumenCuadre {
  pagos: PagoDeCuadre[];
}

export interface RepartidorConCuadres {
  id: number;
  nombre: string;
}

export const MOTIVO_PAGO_EN_REVISION = 'Factura anulada; requiere revisión manual';

export interface PagoEnRevision {
  id: number;
  monto: number;
  fecha: string;
  factura: { numero: number };
  pedido: { numero: number };
  cliente: { nombre: string };
  recibidoPor: { id: number; nombre: string };
  motivo: string;
}

export interface PagosEnRevision {
  pagos: PagoEnRevision[];
}

export interface FiltroReporteVentas {
  desde: string;
  hasta: string;
}

export interface VentasDelDia {
  fecha: string;
  cantidad: number;
  total: number;
}

export interface ReporteVentas {
  desde: string;
  hasta: string;
  cantidad: number;
  total: number;
  dias: VentasDelDia[];
}

export interface UtilidadDelDia {
  fecha: string;
  ventasBrutas: number;
  creditosAprobados: number;
  ventasNetas: number;
  costoVendido: number;
  utilidadBruta: number;
}

export interface ReporteUtilidad {
  desde: string;
  hasta: string;
  ventasBrutas: number;
  creditosAprobados: number;
  ventasNetas: number;
  costoVendido: number;
  utilidadBruta: number;
  margen: number | null;
  lineasSinCosto: number;
  dias: UtilidadDelDia[];
}

export const TRAMOS_CARTERA = [
  'sin_vencimiento',
  'por_vencer',
  'vencida_1_30',
  'vencida_31_60',
  'vencida_61_90',
  'vencida_mas_90',
] as const;

export type TramoCartera = (typeof TRAMOS_CARTERA)[number];

export interface SaldoTramoCartera {
  tramo: TramoCartera;
  cantidad: number;
  saldo: number;
}

export interface ReporteCartera {
  fechaCorte: string;
  cantidad: number;
  saldo: number;
  tramos: SaldoTramoCartera[];
}

export const LIMITE_REPORTE_PRODUCTOS = 20;

export interface ProductoEntregado {
  posicion: number;
  producto: { codigo: string; nombre: string };
  variante: { codigo: string | null; nombre: string } | null;
  unidadesEntregadas: number;
  ventasBrutas: number;
}

export interface ReporteProductos {
  desde: string;
  hasta: string;
  limite: number;
  total: number;
  productos: ProductoEntregado[];
}

export const ESTADOS_EXCEPCION_PAGO = ['abierta', 'cerrada'] as const;

export type EstadoExcepcionPago = (typeof ESTADOS_EXCEPCION_PAGO)[number];

export const CUSTODIAS_EXCEPCION_PAGO = ['sin_verificar', 'banco', 'persona'] as const;

export type CustodiaExcepcionPago = (typeof CUSTODIAS_EXCEPCION_PAGO)[number];

export const RESULTADOS_EXCEPCION_PAGO = [
  'no_recibida',
  'registrado_por_error',
  'devuelta',
] as const;

export type ResultadoExcepcionPago = (typeof RESULTADOS_EXCEPCION_PAGO)[number];

export const TIPOS_EVENTO_EXCEPCION_PAGO = [
  'abierta',
  'recepcion_verificada',
  'entregado_a_bodega',
  'no_recibida',
  'registrado_por_error',
  'devuelta',
] as const;

export type TipoEventoExcepcionPago = (typeof TIPOS_EVENTO_EXCEPCION_PAGO)[number];

export const ACCIONES_EXCEPCION_PAGO = [
  'verificar_recepcion',
  'marcar_no_recibida',
  'registrado_por_error',
  'entregar_a_bodega',
  'devolver_al_cliente',
] as const;

export type AccionExcepcionPago = (typeof ACCIONES_EXCEPCION_PAGO)[number];

export const ESTADOS_PAGO_REGISTRADO = ['pendiente', 'confirmado', 'cuadrado'] as const;

export type EstadoPagoRegistrado = (typeof ESTADOS_PAGO_REGISTRADO)[number];

export interface PersonaExcepcion {
  id: number;
  nombre: string;
}

export interface ResumenExcepcionPago {
  id: number;
  estado: EstadoExcepcionPago;
  custodia: CustodiaExcepcionPago;
  resultado: ResultadoExcepcionPago | null;
}

export interface ExcepcionPago extends ResumenExcepcionPago {
  version: number;
  custodio: PersonaExcepcion | null;
  abiertaEn: string;
  abiertaPor: PersonaExcepcion | null;
  cargaInicial: boolean;
  cerradaEn: string | null;
  cerradaPor: PersonaExcepcion | null;
  pago: {
    id: number;
    monto: number;
    medio: MedioPago;
    fecha: string;
    recibidoPor: PersonaExcepcion;
    estado: EstadoPagoRegistrado;
  };
  factura: { numero: number };
  pedido: { numero: number };
  cliente: { nombre: string };
  accionesDisponibles: AccionExcepcionPago[];
}

export interface EventoExcepcionPago {
  id: number;
  tipo: TipoEventoExcepcionPago;
  registradoPor: PersonaExcepcion | null;
  entregadoPor: PersonaExcepcion | null;
  recibidoPor: PersonaExcepcion | null;
  custodiaResultante: CustodiaExcepcionPago | null;
  custodioResultante: PersonaExcepcion | null;
  nota: string | null;
  referencia: string | null;
  fechaHecho: string;
  registradoEn: string;
}

export interface ReembolsoPago {
  id: number;
  monto: number;
  medioSalida: MedioPago;
  entregadoPor: PersonaExcepcion;
  registradoPor: PersonaExcepcion;
  fechaDevolucion: string;
  referencia: string | null;
  registradoEn: string;
}

export interface DetalleExcepcionPago extends ExcepcionPago {
  eventos: EventoExcepcionPago[];
  reembolso: ReembolsoPago | null;
}

export interface FiltroExcepcionesPago {
  estado?: EstadoExcepcionPago;
  medio?: MedioPago;
  custodia?: CustodiaExcepcionPago;
  pagina?: number;
  porPagina?: number;
}

export interface PaginaExcepcionesPago {
  excepciones: ExcepcionPago[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export interface SolicitudAccionExcepcionPago {
  accion: AccionExcepcionPago;
  nota: string;
  fechaHecho: string;
  referencia?: string | null;
  custodia?: Exclude<CustodiaExcepcionPago, 'sin_verificar'>;
  custodioId?: number;
  entregadoPorId?: number;
  recibidoPorId?: number;
  medioSalida?: MedioPago;
  versionEsperada: number;
  claveIdempotencia: string;
}

export interface PagoDeFactura {
  id: number;
  monto: number;
  medio: MedioPago;
  fecha: string;
  recibidoPor: PersonaExcepcion;
  estado: EstadoPagoRegistrado;
  excepcion: ResumenExcepcionPago | null;
}
