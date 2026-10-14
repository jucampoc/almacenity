import { Injectable } from '@nestjs/common';
import type { FormaPago, Prisma } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { SELECCION_CLIENTE } from '../clientes/clientes.repository';

const CLAVE_BLOQUEO_NUMERO = 'facturas.numero';

const INCLUSION_FACTURA = {
  pedido: {
    select: {
      numero: true,
      estado: true,
      actualizadoEn: true,
      cliente: { select: SELECCION_CLIENTE },
    },
  },
} satisfies Prisma.FacturaInclude;

export type FacturaConPedido = Prisma.FacturaGetPayload<{ include: typeof INCLUSION_FACTURA }>;

export interface DatosFacturaNueva {
  numero: number;
  pedidoId: number;
  fecha: Date;
  formaPago: FormaPago;
  fechaVencimiento: Date | null;
  total: Prisma.Decimal;
}

@Injectable()
export class FacturasRepository {
  async siguienteNumero(tx: Transaccion): Promise<number> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${CLAVE_BLOQUEO_NUMERO}, 0))`;
    const filas = await tx.$queryRaw<{ siguiente: number }[]>`
      SELECT (COALESCE(MAX(numero), 0) + 1)::int AS siguiente FROM facturas`;
    return filas[0].siguiente;
  }

  buscarPorPedido(tx: Transaccion, pedidoId: number): Promise<FacturaConPedido | null> {
    return tx.factura.findUnique({ where: { pedidoId }, include: INCLUSION_FACTURA });
  }

  async crear(tx: Transaccion, datos: DatosFacturaNueva): Promise<FacturaConPedido> {
    await tx.pedido.update({ where: { id: datos.pedidoId }, data: { estado: 'facturado' } });
    return tx.factura.create({
      data: { ...datos, saldo: datos.total },
      include: INCLUSION_FACTURA,
    });
  }
}
