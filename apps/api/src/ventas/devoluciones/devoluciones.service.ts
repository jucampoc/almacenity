import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DetalleDevolucion,
  FiltroDevoluciones,
  FiltroPedidosParaDevolucion,
  PaginaPedidosParaDevolucion,
  PedidoParaDevolucion,
  PaginaDevoluciones,
  ResumenDevolucion,
  SolicitudRegistrarDevolucion,
  SolicitudResolverDevolucion,
} from '@almacenity/tipos';
import { FotosPrivadas } from '../../comun/almacenamiento/fotos-privadas';
import { Origen, Prisma } from '../../generated/prisma/client';
import { MovimientosService } from '../../inventario/movimientos/movimientos.service';
import { VentasRepository } from '../ventas.repository';
import { MENSAJE_PEDIDO_INEXISTENTE } from '../ventas.service';
import {
  DevolucionesRepository,
  type FilaDetalleDevolucion,
  type FilaPedidoDevolucion,
  type FilaDevolucion,
  type FilaDevolucionBase,
} from './devoluciones.repository';

export const POR_PAGINA_DEVOLUCIONES = 20;
export const MENSAJE_DEVOLUCION_INEXISTENTE = 'La devolución no existe';
export const MENSAJE_SIN_FACTURA_VIGENTE =
  'El pedido de esta devolución no tiene una factura vigente donde aplicar el crédito';
export const MENSAJE_PEDIDO_NO_ENTREGADO =
  'Solo se pueden registrar devoluciones de pedidos entregados';
export const MENSAJE_LINEA_AJENA = 'La línea indicada no pertenece a este pedido';

export function mensajeCantidadExcedida(disponible: number, vendida: number): string {
  if (disponible === 0) {
    return `Ya hay devoluciones por las ${vendida} unidades vendidas de esta línea`;
  }
  const unidades = disponible === 1 ? '1 unidad más' : `${disponible} unidades más`;
  return `Solo se puede devolver ${unidades} de esta línea (se vendieron ${vendida})`;
}

export function mensajeYaResuelta(estado: string): string {
  return `La devolución ya fue ${estado} y no se puede cambiar`;
}

const PESOS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatearPesos(valor: Prisma.Decimal): string {
  return PESOS.format(valor.toNumber());
}

export function mensajeCreditoExcedido(credito: Prisma.Decimal, saldo: Prisma.Decimal): string {
  return `El crédito de ${formatearPesos(credito)} supera el saldo de la factura (${formatearPesos(saldo)})`;
}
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

export function aDetalleDevolucion(
  fila: FilaDetalleDevolucion,
  fotosPrivadas: FotosPrivadas,
): DetalleDevolucion {
  return {
    ...aDatosDevolucion(fila),
    fotos: fila.fotos.map(function (foto) {
      return { id: foto.id, url: fotosPrivadas.urlFotoDevolucion(foto.url, fila.id) };
    }),
  };
}

export function aPedidoParaDevolucion(
  fila: FilaPedidoDevolucion,
  comprometido: Map<number, number>,
): PedidoParaDevolucion {
  return {
    numero: fila.numero,
    fecha: fila.creadoEn.toISOString(),
    fechaEntrega: fila.fechaEntrega ? fila.fechaEntrega.toISOString() : null,
    cliente: { id: fila.cliente.id, nombre: fila.cliente.nombre },
    lineas: fila.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        pedidoDetalleId: detalle.id,
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        codigoVariante: producto.manejaVariantes ? detalle.variante.codigo : null,
        cantidadVendida: detalle.cantidad,
        cantidadDisponible: Math.max(detalle.cantidad - (comprometido.get(detalle.id) ?? 0), 0),
      };
    }),
  };
}

@Injectable()
export class DevolucionesService {
  constructor(
    private readonly repositorio: DevolucionesRepository,
    private readonly pedidos: VentasRepository,
    private readonly movimientos: MovimientosService,
    private readonly fotosPrivadas: FotosPrivadas,
  ) {}

  async buscarPedidosEntregados(
    filtro: FiltroPedidosParaDevolucion,
  ): Promise<PaginaPedidosParaDevolucion> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_DEVOLUCIONES;
    const [filas, total] = await this.repositorio.buscarPedidosEntregados({
      texto: filtro.busqueda?.trim() || null,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      pedidos: filas.map(function (fila) {
        return {
          numero: fila.numero,
          fechaEntrega: fila.fechaEntrega ? fila.fechaEntrega.toISOString() : null,
          cliente: { id: fila.clienteId, nombre: fila.clienteNombre },
        };
      }),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async buscarPedido(numero: number): Promise<PedidoParaDevolucion> {
    const fila =
      numero >= 1 && numero <= MAXIMO_ID
        ? await this.repositorio.buscarPedidoParaDevolucion(numero)
        : null;
    if (!fila) {
      throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
    }
    if (fila.estado !== 'entregado') {
      throw new ConflictException(MENSAJE_PEDIDO_NO_ENTREGADO);
    }
    const comprometido = await this.repositorio.sumarComprometidoPorLinea(
      fila.detalles.map(function (detalle) {
        return detalle.id;
      }),
    );
    return aPedidoParaDevolucion(fila, comprometido);
  }

  registrar(numero: number, solicitud: SolicitudRegistrarDevolucion): Promise<DetalleDevolucion> {
    if (numero < 1 || numero > MAXIMO_ID) {
      return Promise.reject(new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE));
    }
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const fotosPrivadas = this.fotosPrivadas;
    return pedidos.enTransaccion(async function (tx) {
      const pedido = await pedidos.bloquearPedido(tx, numero);
      if (!pedido) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      if (pedido.estado !== 'entregado') {
        throw new ConflictException(MENSAJE_PEDIDO_NO_ENTREGADO);
      }
      const linea =
        solicitud.pedidoDetalleId <= MAXIMO_ID
          ? await repositorio.buscarLinea(tx, pedido.id, solicitud.pedidoDetalleId)
          : null;
      if (!linea) {
        throw new BadRequestException(MENSAJE_LINEA_AJENA);
      }
      const comprometida = await repositorio.sumarComprometido(tx, linea.id);
      if (comprometida + solicitud.cantidad > linea.cantidad) {
        throw new ConflictException(
          mensajeCantidadExcedida(linea.cantidad - comprometida, linea.cantidad),
        );
      }
      const id = await repositorio.crear(tx, {
        pedidoDetalleId: linea.id,
        cantidad: solicitud.cantidad,
        motivo: solicitud.motivo,
      });
      return aDetalleDevolucion(
        (await repositorio.buscar(id, tx)) as FilaDetalleDevolucion,
        fotosPrivadas,
      );
    });
  }

  resolver(
    id: number,
    solicitud: SolicitudResolverDevolucion,
    usuarioId: number,
  ): Promise<DetalleDevolucion> {
    if (id < 1 || id > MAXIMO_ID) {
      return Promise.reject(new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE));
    }
    const repositorio = this.repositorio;
    const pedidos = this.pedidos;
    const movimientos = this.movimientos;
    const fotosPrivadas = this.fotosPrivadas;
    return pedidos.enTransaccion(async function (tx) {
      const numeroPedido = await repositorio.buscarNumeroPedido(tx, id);
      if (numeroPedido === null) {
        throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
      }
      await pedidos.bloquearPedido(tx, numeroPedido);
      const devolucion = await repositorio.bloquear(tx, id);
      if (!devolucion) {
        throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
      }
      if (devolucion.estado !== 'pendiente') {
        if (devolucion.estado !== solicitud.estado) {
          throw new ConflictException(mensajeYaResuelta(devolucion.estado));
        }
      } else {
        let credito = new Prisma.Decimal(0);
        if (solicitud.estado === 'aprobada') {
          credito = new Prisma.Decimal(devolucion.precioUnitario).times(devolucion.cantidad);
          const factura = await repositorio.bloquearFactura(tx, devolucion.pedidoId);
          if (!factura || factura.estado === 'anulada') {
            throw new ConflictException(MENSAJE_SIN_FACTURA_VIGENTE);
          }
          const saldo = new Prisma.Decimal(factura.saldo);
          if (credito.greaterThan(saldo)) {
            throw new ConflictException(mensajeCreditoExcedido(credito, saldo));
          }
          const nuevoSaldo = saldo.minus(credito);
          await repositorio.actualizarSaldo(
            tx,
            factura.id,
            nuevoSaldo,
            nuevoSaldo.isZero() ? 'pagada' : factura.estado,
          );
          await movimientos.aplicarMovimientos(
            tx,
            [
              {
                varianteId: devolucion.varianteId,
                tipo: 'devolucion',
                cantidad: devolucion.cantidad,
                motivo: `Devolución #${id} aprobada: llega dañada y no vuelve al stock vendible`,
                pedidoId: devolucion.pedidoId,
                permitirInactiva: true,
              },
              {
                varianteId: devolucion.varianteId,
                tipo: 'merma',
                cantidad: -devolucion.cantidad,
                motivo: `Merma por la devolución #${id}`,
                pedidoId: devolucion.pedidoId,
                permitirInactiva: true,
              },
            ],
            { usuarioId, origen: Origen.persona },
          );
        }
        await repositorio.resolver(tx, id, {
          estado: solicitud.estado,
          montoCredito: credito,
          resueltoPorId: usuarioId,
          fechaResolucion: new Date(),
        });
      }
      return aDetalleDevolucion(
        (await repositorio.buscar(id, tx)) as FilaDetalleDevolucion,
        fotosPrivadas,
      );
    });
  }

  async obtener(id: number): Promise<DetalleDevolucion> {
    const fila = id >= 1 && id <= MAXIMO_ID ? await this.repositorio.buscar(id) : null;
    if (!fila) {
      throw new NotFoundException(MENSAJE_DEVOLUCION_INEXISTENTE);
    }
    return aDetalleDevolucion(fila, this.fotosPrivadas);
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
