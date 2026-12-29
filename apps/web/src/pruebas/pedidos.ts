import type {
  DetallePedidoCliente,
  PaginaMisPedidos,
  ResumenPedidoCliente,
} from '@almacenity/tipos';
import type { UsuarioDePrueba } from './sesion';

export const CLIENTE: UsuarioDePrueba = {
  id: 9,
  nombre: 'Cliente Uno',
  rolPredeterminado: 'cliente',
};

export function crearResumen(cambios: Partial<ResumenPedidoCliente> = {}): ResumenPedidoCliente {
  return {
    numero: 7,
    fecha: '2026-10-13T15:00:00.000Z',
    estado: 'pendiente',
    total: 73700,
    unidades: 5,
    lineas: 2,
    ...cambios,
  };
}

export function crearPaginaPedidos(
  pedidos: ResumenPedidoCliente[],
  cambios: Partial<PaginaMisPedidos> = {},
): PaginaMisPedidos {
  return {
    pedidos,
    total: pedidos.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: pedidos.length > 0 ? 1 : 0,
    ...cambios,
  };
}

export function crearDetalle(cambios: Partial<DetallePedidoCliente> = {}): DetallePedidoCliente {
  return {
    mayorista: false,
    id: 4,
    numero: 7,
    estado: 'pendiente',
    fecha: '2026-10-13T15:00:00.000Z',
    nota: 'Entregar en la tarde',
    total: 73700,
    lineas: [
      {
        varianteId: 1,
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        cantidad: 3,
        precioUnitario: 9900,
        subtotal: 29700,
      },
      {
        varianteId: 8,
        codigo: 'P-007',
        nombre: 'Toalla de baño',
        variante: 'Azul',
        cantidad: 2,
        precioUnitario: 22000,
        subtotal: 44000,
      },
    ],
    factura: null,
    planCuotas: null,
    fechaEntrega: null,
    version: '2026-10-13T15:00:00.000Z',
    cancelacion: null,
    ...cambios,
  };
}
