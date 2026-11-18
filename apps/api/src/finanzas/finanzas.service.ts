import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FacturaPorCobrar,
  FiltroFacturasPorCobrar,
  PaginaFacturasPorCobrar,
  RespuestaRegistrarPago,
  SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { FinanzasRepository, type FilaFacturaPorCobrar } from './finanzas.repository';

const POR_PAGINA_FACTURAS_POR_COBRAR = 20;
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

  registrarPago(
    numero: number,
    solicitud: SolicitudRegistrarPago,
    usuarioId: number,
  ): Promise<RespuestaRegistrarPago> {
    if (numero < 1 || numero > MAXIMO_NUMERO) {
      return Promise.reject(new NotFoundException(MENSAJE_FACTURA_NO_COBRABLE));
    }
    const repositorio = this.repositorio;
    const monto = new Prisma.Decimal(solicitud.monto);
    return repositorio.enTransaccion(async function (tx) {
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
      });
      return {
        pago: {
          id: pago.id,
          monto: pago.monto.toNumber(),
          medio: pago.medio,
          confirmado: pago.confirmado,
          fecha: pago.fecha.toISOString(),
        },
        factura: aFacturaPorCobrar(await repositorio.buscarFacturaPorCobrar(tx, factura.id)),
      };
    });
  }
}
