import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FacturaPorCobrar,
  FiltroFacturasPorCobrar,
  FiltroTransferenciasPendientes,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PagoRegistrado,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
  TransferenciaPendiente,
} from '@almacenity/tipos';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import { Prisma } from '../generated/prisma/client';
import type { Transaccion } from '../inventario/movimientos/movimientos.repository';
import {
  FinanzasRepository,
  type FilaFacturaPorCobrar,
  type FilaPago,
  type FilaPagoExistente,
  type FilaTransferenciaPendiente,
} from './finanzas.repository';

const POR_PAGINA_FACTURAS_POR_COBRAR = 20;
const POR_PAGINA_TRANSFERENCIAS = 20;
const MAXIMO_NUMERO = 2147483647;
export const MENSAJE_FACTURA_NO_COBRABLE = 'La factura no existe o no está entre tus cobros';

const PESOS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function mensajePagoExcedido(disponible: Prisma.Decimal): string {
  return `El pago supera lo que falta por cobrar de la factura (${PESOS.format(disponible.toNumber())})`;
}

export const MENSAJE_CLAVE_PAGO_REUTILIZADA =
  'La clave de idempotencia ya se usó en otro pago con datos distintos';

export interface ResultadoRegistrarPago {
  respuesta: RespuestaRegistrarPago;
  creado: boolean;
}

function aPagoRegistrado(pago: FilaPago): PagoRegistrado {
  return {
    id: pago.id,
    monto: pago.monto.toNumber(),
    medio: pago.medio,
    confirmado: pago.confirmado,
    fecha: pago.fecha.toISOString(),
  };
}

function esMismoPago(
  existente: FilaPagoExistente,
  numero: number,
  solicitud: SolicitudRegistrarPago,
  usuarioId: number,
): boolean {
  return (
    existente.recibidoPorId === usuarioId &&
    existente.factura.numero === numero &&
    existente.medio === solicitud.medio &&
    existente.monto.equals(new Prisma.Decimal(solicitud.monto))
  );
}

async function resolverReintento(
  existente: FilaPagoExistente,
  numero: number,
  solicitud: SolicitudRegistrarPago,
  usuarioId: number,
  tx: Transaccion | undefined,
  repositorio: FinanzasRepository,
): Promise<ResultadoRegistrarPago> {
  if (!esMismoPago(existente, numero, solicitud, usuarioId)) {
    throw new ConflictException(MENSAJE_CLAVE_PAGO_REUTILIZADA);
  }
  return {
    respuesta: {
      pago: aPagoRegistrado(existente),
      factura: aFacturaPorCobrar(await repositorio.buscarFacturaPorCobrar(existente.facturaId, tx)),
    },
    creado: false,
  };
}

export function aTransferenciaPendiente(fila: FilaTransferenciaPendiente): TransferenciaPendiente {
  return {
    id: fila.id,
    monto: fila.monto.toNumber(),
    fecha: fila.fecha.toISOString(),
    recibidoPor: { id: fila.recibidoPor.id, nombre: fila.recibidoPor.nombre },
    factura: { numero: fila.factura.numero, saldo: fila.factura.saldo.toNumber() },
    pedido: { numero: fila.factura.pedido.numero },
    cliente: { nombre: fila.factura.pedido.cliente.nombre },
  };
}

export function aFacturaPorCobrar(fila: FilaFacturaPorCobrar): FacturaPorCobrar {
  const pendientes = fila.pagos.reduce(function (suma, pago) {
    return suma.plus(pago.monto);
  }, new Prisma.Decimal(0));
  const disponible = Prisma.Decimal.max(fila.saldo.minus(pendientes), 0);
  return {
    numero: fila.numero,
    fecha: fila.fecha.toISOString(),
    fechaVencimiento: fila.fechaVencimiento ? fila.fechaVencimiento.toISOString() : null,
    total: fila.total.toNumber(),
    saldo: fila.saldo.toNumber(),
    cliente: { id: fila.pedido.cliente.id, nombre: fila.pedido.cliente.nombre },
    pedido: { numero: fila.pedido.numero },
    pagosPendientes: pendientes.toNumber(),
    disponible: disponible.toNumber(),
  };
}

@Injectable()
export class FinanzasService {
  constructor(private readonly repositorio: FinanzasRepository) {}

  async listarFacturasPorCobrar(
    distribuidorId: number,
    filtro: FiltroFacturasPorCobrar,
  ): Promise<PaginaFacturasPorCobrar> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_FACTURAS_POR_COBRAR;
    const [filas, total] = await this.repositorio.listarFacturasPorCobrar({
      distribuidorId,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      facturas: filas.map(aFacturaPorCobrar),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async listarTransferenciasPendientes(
    filtro: FiltroTransferenciasPendientes,
  ): Promise<PaginaTransferenciasPendientes> {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_TRANSFERENCIAS;
    const [filas, total] = await this.repositorio.listarTransferenciasPendientes({
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    return {
      transferencias: filas.map(aTransferenciaPendiente),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async registrarPago(
    numero: number,
    solicitud: SolicitudRegistrarPago,
    usuarioId: number,
  ): Promise<ResultadoRegistrarPago> {
    if (numero < 1 || numero > MAXIMO_NUMERO) {
      throw new NotFoundException(MENSAJE_FACTURA_NO_COBRABLE);
    }
    const repositorio = this.repositorio;
    const monto = new Prisma.Decimal(solicitud.monto);
    try {
      return await repositorio.enTransaccion(async function (tx) {
        await repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
        const existente = await repositorio.buscarPagoPorClave(solicitud.claveIdempotencia, tx);
        if (existente) {
          return resolverReintento(existente, numero, solicitud, usuarioId, tx, repositorio);
        }
        const factura = await repositorio.bloquearFacturaCobrable(tx, numero, usuarioId);
        if (!factura) {
          throw new NotFoundException(MENSAJE_FACTURA_NO_COBRABLE);
        }
        const pendientes = await repositorio.sumarPagosPendientes(tx, factura.id);
        if (pendientes.plus(monto).greaterThan(factura.saldo)) {
          throw new ConflictException(
            mensajePagoExcedido(Prisma.Decimal.max(factura.saldo.minus(pendientes), 0)),
          );
        }
        const pago = await repositorio.crearPago(tx, {
          facturaId: factura.id,
          monto,
          medio: solicitud.medio,
          recibidoPorId: usuarioId,
          claveIdempotencia: solicitud.claveIdempotencia,
        });
        return {
          respuesta: {
            pago: aPagoRegistrado(pago),
            factura: aFacturaPorCobrar(await repositorio.buscarFacturaPorCobrar(factura.id, tx)),
          },
          creado: true,
        };
      });
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'pagos', 'clave_idempotencia')) {
        throw error;
      }
      const existente = await repositorio.buscarPagoPorClave(solicitud.claveIdempotencia);
      if (!existente) {
        throw error;
      }
      return resolverReintento(existente, numero, solicitud, usuarioId, undefined, repositorio);
    }
  }
}
