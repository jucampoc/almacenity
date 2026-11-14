import { Injectable } from '@nestjs/common';
import type { FiltroDevoluciones, PaginaDevoluciones, ResumenDevolucion } from '@almacenity/tipos';
import { DevolucionesRepository, type FilaDevolucion } from './devoluciones.repository';

export const POR_PAGINA_DEVOLUCIONES = 20;

export function aResumenDevolucion(fila: FilaDevolucion): ResumenDevolucion {
  const detalle = fila.pedidoDetalle;
  const producto = detalle.variante.producto;
  return {
    id: fila.id,
    fecha: fila.creadoEn.toISOString(),
    estado: fila.estado,
    cantidad: fila.cantidad,
    motivo: fila.motivo,
    montoCredito: fila.montoCredito.toNumber(),
    fotos: fila._count.fotos,
    pedido: { numero: detalle.pedido.numero, estado: detalle.pedido.estado },
    cliente: { id: detalle.pedido.cliente.id, nombre: detalle.pedido.cliente.nombre },
    linea: {
      varianteId: detalle.varianteId,
      codigo: producto.codigo,
      nombre: producto.nombre,
      variante: producto.manejaVariantes ? detalle.variante.nombre : null,
      codigoVariante: producto.manejaVariantes ? detalle.variante.codigo : null,
      cantidadPedida: detalle.cantidad,
      precioUnitario: detalle.precioUnitario.toNumber(),
    },
    resolucion:
      fila.resueltoPor && fila.fechaResolucion
        ? {
            fecha: fila.fechaResolucion.toISOString(),
            usuario: { id: fila.resueltoPor.id, nombre: fila.resueltoPor.nombre },
          }
        : null,
  };
}

@Injectable()
export class DevolucionesService {
  constructor(private readonly repositorio: DevolucionesRepository) {}

  async listar(filtro: FiltroDevoluciones): Promise<PaginaDevoluciones> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_DEVOLUCIONES;
    const [filas, total] = await this.repositorio.listar({
      estado: filtro.estado,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      devoluciones: filas.map(aResumenDevolucion),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }
}
