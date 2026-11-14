import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  DetalleDevolucion,
  FiltroDevoluciones,
  PaginaDevoluciones,
  ResumenDevolucion,
} from '@almacenity/tipos';
import {
  DevolucionesRepository,
  type FilaDetalleDevolucion,
  type FilaDevolucion,
  type FilaDevolucionBase,
} from './devoluciones.repository';

export const POR_PAGINA_DEVOLUCIONES = 20;
export const MENSAJE_DEVOLUCION_INEXISTENTE = 'La devolución no existe';
const MAXIMO_ID = 2147483647;

function aDatosDevolucion(fila: FilaDevolucionBase): Omit<ResumenDevolucion, 'fotos'> {
  const detalle = fila.pedidoDetalle;
  const producto = detalle.variante.producto;
  return {
    id: fila.id,
    fecha: fila.creadoEn.toISOString(),
    estado: fila.estado,
    cantidad: fila.cantidad,
    motivo: fila.motivo,
    montoCredito: fila.montoCredito.toNumber(),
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

export function aResumenDevolucion(fila: FilaDevolucion): ResumenDevolucion {
  return { ...aDatosDevolucion(fila), fotos: fila._count.fotos };
}

export function aDetalleDevolucion(fila: FilaDetalleDevolucion): DetalleDevolucion {
  return {
    ...aDatosDevolucion(fila),
    fotos: fila.fotos.map(function (foto) {
      return { id: foto.id, url: foto.url };
    }),
  };
}

@Injectable()
export class DevolucionesService {
  constructor(private readonly repositorio: DevolucionesRepository) {}

  async obtener(id: number): Promise<DetalleDevolucion> {
    const fila = id >= 1 && id <= MAXIMO_ID ? await this.repositorio.buscar(id) : null;
    if (!fila) {
      throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
    }
    return aDetalleDevolucion(fila);
  }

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
