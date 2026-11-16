import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calcularPermisosEfectivos,
  type PedidoAsignacion,
  type PedidoDespacho,
  type PedidoEntrega,
  type TableroDespacho,
  type TableroEntregas,
} from '@almacenity/tipos';
import { Origen } from '../../generated/prisma/client';
import { MovimientosService } from '../../inventario/movimientos/movimientos.service';
import { ReservasService } from '../../inventario/reservas/reservas.service';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import {
  EntregasRepository,
  type CandidatoRepartidor,
  type FilaDespacho,
  type FilaEntrega,
} from './entregas.repository';

export const MENSAJE_ASIGNACION_EN_REPARTO =
  'No se puede cambiar el repartidor de un pedido que ya está en reparto';
export const MENSAJE_ASIGNACION_NO_EMPACADO =
  'Solo se puede asignar repartidor a pedidos empacados';
export const MENSAJE_REPARTIDOR_NO_ELEGIBLE =
  'El usuario elegido no está activo o no puede hacer entregas';
export const MENSAJE_SIN_ACEPTAR = 'Debes aceptar el pedido antes de iniciar el reparto';
export const MENSAJE_ASIGNADO_A_OTRO = 'Este pedido está asignado a otro repartidor';
export const MENSAJE_NO_INICIABLE = 'Solo se puede iniciar el reparto de pedidos empacados';
export const MENSAJE_SIN_REPARTIDOR =
  'Este pedido no tiene repartidor; debe aceptarse e iniciar el reparto antes de entregarlo';
export const MENSAJE_NO_ENTREGABLE = 'Solo se pueden entregar pedidos en reparto';
const MAXIMO_NUMERO = 2147483647;

export function aPedidoEntrega(fila: FilaEntrega): PedidoEntrega {
  return {
    numero: fila.numero,
    estado: fila.estado,
    fecha: fila.creadoEn.toISOString(),
    fechaEntrega: fila.fechaEntrega ? fila.fechaEntrega.toISOString() : null,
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

function aPedidoDespacho(fila: FilaDespacho): PedidoDespacho {
  if (!fila.distribuidor) {
    throw new Error(`El pedido #${fila.numero} no tiene repartidor`);
  }
  return {
    ...aPedidoEntrega(fila),
    repartidor: { id: fila.distribuidor.id, nombre: fila.distribuidor.nombre },
  };
}

function aPedidoAsignacion(fila: FilaDespacho): PedidoAsignacion {
  return {
    ...aPedidoEntrega(fila),
    repartidor: fila.distribuidor
      ? { id: fila.distribuidor.id, nombre: fila.distribuidor.nombre }
      : null,
  };
}

function esRepartidorElegible(candidato: CandidatoRepartidor): boolean {
  if (candidato.rol === 'desarrollador') {
    return false;
  }
  return calcularPermisosEfectivos(candidato.rol, candidato.permisos).includes(
    'entregas.gestionar',
  );
}

@Injectable()
export class EntregasService {
  constructor(
    private readonly repositorio: EntregasRepository,
    private readonly pedidos: VentasRepository,
    private readonly reservas: ReservasService,
    private readonly movimientos: MovimientosService,
  ) {}

  entregar(numero: number, usuarioId: number): Promise<PedidoEntrega> {
    if (numero < 1 || numero > MAXIMO_NUMERO) {
      return Promise.reject(new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE));
    }
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const reservas = this.reservas;
    const movimientos = this.movimientos;
    return pedidos.enTransaccion(async function (tx) {
      const bloqueado = await pedidos.bloquearPedido(tx, numero);
      if (!bloqueado) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      const actual = await repositorio.buscarAsignacion(tx, bloqueado.id);
      if (actual.distribuidorId === null) {
        throw new ConflictException(MENSAJE_SIN_REPARTIDOR);
      }
      if (actual.distribuidorId !== usuarioId) {
        throw new ConflictException(MENSAJE_ASIGNADO_A_OTRO);
      }
      if (actual.estado === 'en_reparto') {
        const lineas = await repositorio.buscarLineasEntrega(tx, bloqueado.id);
        await reservas.liberar(tx, lineas);
        await movimientos.aplicarMovimientos(
          tx,
          lineas.map(function (linea) {
            return {
              varianteId: linea.varianteId,
              tipo: 'salida' as const,
              cantidad: -linea.cantidad,
              costoUnitario: linea.costoUnitario.toNumber(),
              motivo: `Entrega del pedido #${numero}`,
              pedidoId: bloqueado.id,
              permitirInactiva: true,
            };
          }),
          { usuarioId, origen: Origen.persona },
        );
        await repositorio.marcarEntregado(tx, bloqueado.id, new Date());
      } else if (actual.estado !== 'entregado') {
        throw new ConflictException(MENSAJE_NO_ENTREGABLE);
      }
      return aPedidoEntrega(await repositorio.buscarEntrega(tx, bloqueado.id));
    });
  }

  iniciar(numero: number, usuarioId: number): Promise<PedidoEntrega> {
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
      if (actual.distribuidorId === null) {
        throw new ConflictException(MENSAJE_SIN_ACEPTAR);
      }
      if (actual.distribuidorId !== usuarioId) {
        throw new ConflictException(MENSAJE_ASIGNADO_A_OTRO);
      }
      if (actual.estado === 'empacado') {
        await repositorio.iniciarReparto(tx, bloqueado.id);
      } else if (actual.estado !== 'en_reparto') {
        throw new ConflictException(MENSAJE_NO_INICIABLE);
      }
      return aPedidoEntrega(await repositorio.buscarEntrega(tx, bloqueado.id));
    });
  }

  asignar(numero: number, repartidorId: number | null): Promise<PedidoAsignacion> {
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
      if (actual.estado === 'en_reparto') {
        throw new ConflictException(MENSAJE_ASIGNACION_EN_REPARTO);
      }
      if (actual.estado !== 'empacado') {
        throw new ConflictException(MENSAJE_ASIGNACION_NO_EMPACADO);
      }
      if (repartidorId !== null) {
        const candidato = await repositorio.buscarCandidatoRepartidor(tx, repartidorId);
        if (!candidato || !candidato.activo || !esRepartidorElegible(candidato)) {
          throw new BadRequestException(MENSAJE_REPARTIDOR_NO_ELEGIBLE);
        }
      }
      if (actual.distribuidorId !== repartidorId) {
        await repositorio.asignar(tx, bloqueado.id, repartidorId);
      }
      return aPedidoAsignacion(await repositorio.buscarDespacho(tx, bloqueado.id));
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

  async despacho(): Promise<TableroDespacho> {
    const [sinAsignar, asignados, candidatos] = await Promise.all([
      this.repositorio.listarDisponibles(),
      this.repositorio.listarAsignadosDespacho(),
      this.repositorio.listarCandidatosRepartidor(),
    ]);
    return {
      sinAsignar: sinAsignar.map(aPedidoEntrega),
      asignados: asignados.map(aPedidoDespacho),
      repartidores: candidatos.filter(esRepartidorElegible).map(function (candidato) {
        return { id: candidato.id, nombre: candidato.nombre };
      }),
    };
  }
}
