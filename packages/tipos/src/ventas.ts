export type EstadoPedido =
  'pendiente' | 'facturado' | 'empacado' | 'en_reparto' | 'entregado' | 'cancelado';

export interface LineaSolicitudPedido {
  varianteId: number;
  cantidad: number;
  precioEsperado: number;
}

export interface SolicitudCrearPedidoCliente {
  lineas: LineaSolicitudPedido[];
  nota?: string;
  claveIdempotencia: string;
}

export interface LineaPedidoCliente {
  varianteId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface PedidoCliente {
  id: number;
  numero: number;
  estado: EstadoPedido;
  fecha: string;
  nota: string | null;
  total: number;
  lineas: LineaPedidoCliente[];
}

export type MotivoLineaSinStock = 'stock' | 'no_disponible';

export interface LineaSinStock {
  varianteId: number;
  nombre: string;
  solicitado: number;
  disponible: number;
  motivo: MotivoLineaSinStock;
}

export interface LineaPrecioCambiado {
  varianteId: number;
  nombre: string;
  precioEsperado: number;
  precioActual: number | null;
}

export interface ErrorStockInsuficiente {
  statusCode: 409;
  message: string;
  error: string;
  lineas: LineaSinStock[];
}

export interface ErrorPrecioCambiado {
  statusCode: 409;
  message: string;
  error: string;
  lineas: LineaPrecioCambiado[];
}
