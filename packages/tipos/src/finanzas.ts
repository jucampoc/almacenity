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

export interface FiltroFacturasPorCobrar {
  pagina?: number;
  porPagina?: number;
}

export interface PaginaFacturasPorCobrar {
  facturas: FacturaPorCobrar[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

export const MEDIOS_PAGO = ['efectivo', 'transferencia'] as const;

export type MedioPago = (typeof MEDIOS_PAGO)[number];

export interface SolicitudRegistrarPago {
  monto: number;
  medio: MedioPago;
  claveIdempotencia: string;
}

export interface PagoRegistrado {
  id: number;
  monto: number;
  medio: MedioPago;
  confirmado: boolean;
  fecha: string;
}

export interface RespuestaRegistrarPago {
  pago: PagoRegistrado;
  factura: FacturaPorCobrar;
}
