import { Injectable } from '@nestjs/common';
import type {
  FiltroPedidosPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import { EmpaqueRepository, type FilaPedidoPorEmpacar } from './empaque.repository';

export const POR_PAGINA_EMPAQUE = 20;

function aPedidoPorEmpacar(fila: FilaPedidoPorEmpacar): PedidoPorEmpacar {
  return {
    numero: fila.numero,
    fecha: fila.creadoEn.toISOString(),
    cliente: fila.cliente,
    nota: fila.nota,
    lineas: fila.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        codigoVariante: detalle.variante.codigo,
        cantidad: detalle.cantidad,
        ubicacion: producto.ubicacion,
      };
    }),
  };
}

@Injectable()
export class EmpaqueService {
  constructor(private readonly repositorio: EmpaqueRepository) {}

  async listarPorEmpacar(filtro: FiltroPedidosPorEmpacar): Promise<PaginaPedidosPorEmpacar> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_EMPAQUE;
    const [filas, total] = await this.repositorio.listarPorEmpacar({
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      pedidos: filas.map(aPedidoPorEmpacar),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }
}
