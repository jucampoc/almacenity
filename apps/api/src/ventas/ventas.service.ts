import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DetallePedidoCliente,
  ErrorPrecioCambiado,
  FacturaPedidoCliente,
  FiltroMisPedidos,
  LineaPrecioCambiado,
  PaginaMisPedidos,
  PedidoCliente,
  PedidoConCliente,
  ResumenPedidoCliente,
  SolicitudCrearPedidoCliente,
  SolicitudCrearPedidoPorCliente,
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
import { aClienteResumen } from './clientes/clientes.service';
import {
  VentasRepository,
  type ClienteDeUsuario,
  type DetalleNuevo,
  type PedidoConDetalles,
  type PedidoConFactura,
  type PedidoCreado,
  type PedidoResumido,
  type PrecioProducto,
} from './ventas.repository';

export const MENSAJE_PRECIO_CAMBIADO = 'El precio de algunos productos cambió';
export const MENSAJE_SIN_CLIENTE =
  'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.';
export const MENSAJE_CLAVE_AJENA = 'La clave de idempotencia ya se usó en otro pedido';
export const MENSAJE_CLIENTE_NO_DISPONIBLE = 'El cliente no existe o está inactivo';
export const MENSAJE_PEDIDO_INEXISTENTE = 'El pedido no existe';
export const POR_PAGINA_MIS_PEDIDOS = 20;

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

export interface ResultadoCrearPedidoPorCliente {
  pedido: PedidoConCliente;
  creado: boolean;
}

export interface ResultadoCreacion {
  pedido: PedidoCreado;
  creado: boolean;
}

export interface AutorPedido {
  creadoPorId: number;
  obtenerCliente: (tx: Transaccion) => Promise<ClienteDeUsuario>;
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

export function aDetallePedidoCliente(pedido: PedidoConFactura): DetallePedidoCliente {
  const factura = pedido.factura;
  const vigente: FacturaPedidoCliente | null =
    factura && factura.estado !== 'anulada'
      ? {
          numero: factura.numero,
          fecha: factura.fecha.toISOString(),
          formaPago: factura.formaPago,
          fechaVencimiento: factura.fechaVencimiento
            ? factura.fechaVencimiento.toISOString()
            : null,
          total: factura.total.toNumber(),
          saldo: factura.saldo.toNumber(),
          estado: factura.estado,
        }
      : null;
  return {
    ...aPedidoCliente(pedido),
    factura: vigente,
    fechaEntrega: pedido.fechaEntrega ? pedido.fechaEntrega.toISOString() : null,
  };
}

export function aResumenPedidoCliente(
  pedido: PedidoResumido,
  unidades: number,
): ResumenPedidoCliente {
  return {
    numero: pedido.numero,
    fecha: pedido.creadoEn.toISOString(),
    estado: pedido.estado,
    total: pedido.total.toNumber(),
    unidades,
    lineas: pedido._count.detalles,
  };
}

function exigirClienteActivo(cliente: ClienteDeUsuario | null): ClienteDeUsuario {
  if (!cliente || !cliente.activo) {
    throw new ForbiddenException(MENSAJE_SIN_CLIENTE);
  }
  return cliente;
}

function resolverExistente(pedido: PedidoCreado, creadoPorId: number): ResultadoCreacion {
  if (pedido.creadoPorId !== creadoPorId) {
    throw new ConflictException(MENSAJE_CLAVE_AJENA);
  }
  return { pedido, creado: false };
}

function exigirClienteDisponible(cliente: ClienteDeUsuario | null): ClienteDeUsuario {
  if (!cliente || !cliente.activo) {
    throw new BadRequestException(MENSAJE_CLIENTE_NO_DISPONIBLE);
  }
  return cliente;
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
    const repositorio = this.repositorio;
    const resultado = await this.crearPedido(solicitud, {
      creadoPorId: usuarioId,
      obtenerCliente: async function (tx) {
        return exigirClienteActivo(await repositorio.buscarClienteDeUsuario(usuarioId, tx));
      },
    });
    return { pedido: aPedidoCliente(resultado.pedido), creado: resultado.creado };
  }

  async crearPedidoPorCliente(
    solicitud: SolicitudCrearPedidoPorCliente,
    usuarioId: number,
  ): Promise<ResultadoCrearPedidoPorCliente> {
    const repositorio = this.repositorio;
    const resultado = await this.crearPedido(solicitud, {
      creadoPorId: usuarioId,
      obtenerCliente: async function (tx) {
        return exigirClienteDisponible(
          await repositorio.buscarClientePorId(solicitud.clienteId, tx),
        );
      },
    });
    return {
      pedido: {
        ...aPedidoCliente(resultado.pedido),
        cliente: aClienteResumen(resultado.pedido.cliente),
      },
      creado: resultado.creado,
    };
  }

  async crearPedido(
    solicitud: SolicitudCrearPedidoCliente,
    autor: AutorPedido,
  ): Promise<ResultadoCreacion> {
    validarSinRepetidas(solicitud);
    const crear = this.crearEnTransaccion.bind(this);
    try {
      return await this.repositorio.enTransaccion(function (tx) {
        return crear(tx, solicitud, autor);
      });
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'pedidos', 'clave_idempotencia')) {
        throw error;
      }
      const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia);
      if (!existente) {
        throw error;
      }
      return resolverExistente(existente, autor.creadoPorId);
    }
  }

  private async crearEnTransaccion(
    tx: Transaccion,
    solicitud: SolicitudCrearPedidoCliente,
    autor: AutorPedido,
  ): Promise<ResultadoCreacion> {
    const cliente = await autor.obtenerCliente(tx);
    await this.repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
    const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia, tx);
    if (existente) {
      return resolverExistente(existente, autor.creadoPorId);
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
      creadoPorId: autor.creadoPorId,
      total: new Prisma.Decimal(totalCentavos).div(100),
      nota: solicitud.nota?.trim() || null,
      claveIdempotencia: solicitud.claveIdempotencia,
      origen: Origen.persona,
      detalles,
    });
    return { pedido, creado: true };
  }

  async listarMisPedidos(filtro: FiltroMisPedidos, usuarioId: number): Promise<PaginaMisPedidos> {
    const cliente = exigirClienteActivo(await this.repositorio.buscarClienteDeUsuario(usuarioId));
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_MIS_PEDIDOS;
    const [pedidos, total] = await this.repositorio.listarPedidosCliente({
      clienteId: cliente.id,
      estado: filtro.estado,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    const unidades =
      pedidos.length > 0
        ? await this.repositorio.sumarUnidades(
            pedidos.map(function (pedido) {
              return pedido.id;
            }),
          )
        : [];
    const unidadesPorPedido = new Map(
      unidades.map(function (fila) {
        return [fila.pedidoId, fila.unidades] as const;
      }),
    );
    return {
      pedidos: pedidos.map(function (pedido) {
        return aResumenPedidoCliente(pedido, unidadesPorPedido.get(pedido.id) ?? 0);
      }),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async obtenerMiPedido(numero: number, usuarioId: number): Promise<DetallePedidoCliente> {
    const cliente = exigirClienteActivo(await this.repositorio.buscarClienteDeUsuario(usuarioId));
    const pedido = await this.repositorio.buscarPedidoCliente(numero, cliente.id);
    if (!pedido) {
      throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
    }
    return aDetallePedidoCliente(pedido);
  }
}
