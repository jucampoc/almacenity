import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PedidoEntrega, TableroEntregas } from '@almacenity/tipos';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import { EntregasRepository, type FilaEntrega } from './entregas.repository';

export const MENSAJE_PEDIDO_TOMADO = 'Otro repartidor ya tomó este pedido';
export const MENSAJE_PEDIDO_NO_ACEPTABLE = 'Solo se pueden aceptar pedidos empacados';
const MAXIMO_NUMERO = 2147483647;
const ESTADOS_PROPIOS = ['empacado', 'en_reparto'];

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
  constructor(
    private readonly repositorio: EntregasRepository,
    private readonly pedidos: VentasRepository,
  ) {}

  aceptar(numero: number, usuarioId: number): Promise<PedidoEntrega> {
    if (numero < 1 || numero > MAXIMO_NUMERO) {
      return Promise.reject(new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE));
    }
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    return pedidos.enTransaccion(async function (tx) {
      const bloqueado = await pedidos.bloquearPedido(tx, numero);
      if (!bloqueado) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      const actual = await repositorio.buscarAsignacion(tx, bloqueado.id);
      if (actual.distribuidorId === usuarioId && ESTADOS_PROPIOS.includes(actual.estado)) {
        return aPedidoEntrega(await repositorio.buscarEntrega(tx, bloqueado.id));
      }
      if (
        actual.distribuidorId !== null &&
        actual.distribuidorId !== usuarioId &&
        actual.estado !== 'cancelado'
      ) {
        throw new ConflictException(MENSAJE_PEDIDO_TOMADO);
      }
      if (actual.estado !== 'empacado') {
        throw new ConflictException(MENSAJE_PEDIDO_NO_ACEPTABLE);
      }
      await repositorio.asignar(tx, bloqueado.id, usuarioId);
      return aPedidoEntrega(await repositorio.buscarEntrega(tx, bloqueado.id));
    });
  }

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
