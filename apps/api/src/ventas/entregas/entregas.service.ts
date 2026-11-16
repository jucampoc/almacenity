import { Injectable } from '@nestjs/common';
import type { PedidoEntrega, TableroEntregas } from '@almacenity/tipos';
import { EntregasRepository, type FilaEntrega } from './entregas.repository';

export function aPedidoEntrega(fila: FilaEntrega): PedidoEntrega {
  return {
    numero: fila.numero,
    estado: fila.estado,
    fecha: fila.creadoEn.toISOString(),
    cliente: {
      id: fila.cliente.id,
      nombre: fila.cliente.nombre,
      telefono: fila.cliente.telefono,
      direccion: fila.cliente.direccion,
    },
    nota: fila.nota,
    lineas: fila.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        codigoVariante: producto.manejaVariantes ? detalle.variante.codigo : null,
        cantidad: detalle.cantidad,
      };
    }),
  };
}

@Injectable()
export class EntregasService {
  constructor(private readonly repositorio: EntregasRepository) {}

  async listar(usuarioId: number): Promise<TableroEntregas> {
    const [disponibles, asignadas] = await Promise.all([
      this.repositorio.listarDisponibles(),
      this.repositorio.listarAsignadas(usuarioId),
    ]);
    return {
      disponibles: disponibles.map(aPedidoEntrega),
      asignadas: asignadas.map(aPedidoEntrega),
    };
  }
}
