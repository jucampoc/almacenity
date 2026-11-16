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
