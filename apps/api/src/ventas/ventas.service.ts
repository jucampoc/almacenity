import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type {
  ErrorPrecioCambiado,
  LineaPrecioCambiado,
  PedidoCliente,
  SolicitudCrearPedidoCliente,
} from '@almacenity/tipos';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import { Origen, Prisma } from '../generated/prisma/client';
import { calcularPrecioVigente } from '../inventario/inventario.service';
import type {
  Transaccion,
  VarianteBloqueada,
} from '../inventario/movimientos/movimientos.repository';
import { nombreVariante } from '../inventario/movimientos/movimientos.service';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type DetalleNuevo,
  type PedidoConDetalles,
  type PrecioProducto,
} from './ventas.repository';

export const MENSAJE_PRECIO_CAMBIADO = 'El precio de algunos productos cambió';
export const MENSAJE_SIN_CLIENTE =
  'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.';
export const MENSAJE_CLAVE_AJENA =
  'La clave de idempotencia ya se usó en un pedido de otro cliente';

export class PrecioCambiadoException extends ConflictException {
  constructor(readonly lineas: LineaPrecioCambiado[]) {
    const cuerpo: ErrorPrecioCambiado = {
      statusCode: 409,
      message: MENSAJE_PRECIO_CAMBIADO,
      error: 'Conflict',
      lineas,
    };
    super(cuerpo);
  }
}

export interface ResultadoCrearPedido {
  pedido: PedidoCliente;
  creado: boolean;
}

export function aCentavos(valor: number | Prisma.Decimal): number {
  return new Prisma.Decimal(valor).mul(100).toDecimalPlaces(0).toNumber();
}

function desdeCentavos(centavos: number): number {
  return centavos / 100;
}

export function aPedidoCliente(pedido: PedidoConDetalles): PedidoCliente {
  return {
    id: pedido.id,
    numero: pedido.numero,
    estado: pedido.estado,
    fecha: pedido.creadoEn.toISOString(),
    nota: pedido.nota,
    total: pedido.total.toNumber(),
    lineas: pedido.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario.toNumber(),
        subtotal: desdeCentavos(aCentavos(detalle.precioUnitario) * detalle.cantidad),
      };
    }),
  };
}

function resolverExistente(pedido: PedidoConDetalles, clienteId: number): ResultadoCrearPedido {
  if (pedido.clienteId !== clienteId) {
    throw new ConflictException(MENSAJE_CLAVE_AJENA);
  }
  return { pedido: aPedidoCliente(pedido), creado: false };
}

function validarSinRepetidas(solicitud: SolicitudCrearPedidoCliente): void {
  const vistas = new Set<number>();
  for (const linea of solicitud.lineas) {
    if (vistas.has(linea.varianteId)) {
      throw new BadRequestException(
        `La variante ${linea.varianteId} aparece más de una vez en el pedido`,
      );
    }
    vistas.add(linea.varianteId);
  }
}

function preciosDe(precios: PrecioProducto[], productoId: number): PrecioProducto[] {
  return precios.filter(function (precio) {
    return precio.productoId === productoId;
  });
}

@Injectable()
export class VentasService {
  constructor(
    private readonly repositorio: VentasRepository,
    private readonly reservas: ReservasService,
  ) {}

  async crearPedidoCliente(
    solicitud: SolicitudCrearPedidoCliente,
    usuarioId: number,
  ): Promise<ResultadoCrearPedido> {
    validarSinRepetidas(solicitud);
    const crear = this.crearEnTransaccion.bind(this);
    try {
      return await this.repositorio.enTransaccion(function (tx) {
        return crear(tx, solicitud, usuarioId);
      });
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'pedidos', 'clave_idempotencia')) {
        throw error;
      }
      const cliente = await this.repositorio.buscarClienteDeUsuario(usuarioId);
      const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia);
      if (!cliente || !existente) {
        throw error;
      }
      return resolverExistente(existente, cliente.id);
    }
  }

  private async crearEnTransaccion(
    tx: Transaccion,
    solicitud: SolicitudCrearPedidoCliente,
    usuarioId: number,
  ): Promise<ResultadoCrearPedido> {
    const cliente = await this.repositorio.buscarClienteDeUsuario(usuarioId, tx);
    if (!cliente || !cliente.activo) {
      throw new ForbiddenException(MENSAJE_SIN_CLIENTE);
    }
    await this.repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
    const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia, tx);
    if (existente) {
      return resolverExistente(existente, cliente.id);
    }

    const variantes = await this.reservas.reservar(tx, solicitud.lineas);
    const ahora = new Date();
    const precios = await this.repositorio.buscarPreciosVigentes(
      tx,
      [
        ...new Set(
          variantes.map(function (variante) {
            return variante.productoId;
          }),
        ),
      ],
      ahora,
    );

    const detalles: DetalleNuevo[] = [];
    const cambiados: LineaPrecioCambiado[] = [];
    let totalCentavos = 0;
    for (const linea of solicitud.lineas) {
      const variante = variantes.find(function (fila) {
        return fila.id === linea.varianteId;
      }) as VarianteBloqueada;
      const precio = calcularPrecioVigente(preciosDe(precios, variante.productoId), ahora);
      if (precio === null || aCentavos(precio) !== aCentavos(linea.precioEsperado)) {
        cambiados.push({
          varianteId: linea.varianteId,
          nombre: nombreVariante(variante),
          precioEsperado: linea.precioEsperado,
          precioActual: precio,
        });
        continue;
      }
      totalCentavos += aCentavos(precio) * linea.cantidad;
      detalles.push({
        varianteId: linea.varianteId,
        cantidad: linea.cantidad,
        precioUnitario: new Prisma.Decimal(precio),
        costoUnitario: new Prisma.Decimal(variante.costoPromedio),
      });
    }
    if (cambiados.length > 0) {
      throw new PrecioCambiadoException(cambiados);
    }

    const pedido = await this.repositorio.crearPedido(tx, {
      clienteId: cliente.id,
      creadoPorId: usuarioId,
      total: new Prisma.Decimal(totalCentavos).div(100),
      nota: solicitud.nota?.trim() || null,
      claveIdempotencia: solicitud.claveIdempotencia,
      origen: Origen.persona,
      detalles,
    });
    return { pedido: aPedidoCliente(pedido), creado: true };
  }
}
