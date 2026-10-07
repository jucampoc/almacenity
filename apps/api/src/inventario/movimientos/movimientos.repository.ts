import { Injectable } from '@nestjs/common';
import {
  MovimientoInventario,
  Origen,
  Prisma,
  TipoMovimiento,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type Transaccion = Prisma.TransactionClient;

export interface VarianteBloqueada {
  id: number;
  nombre: string;
  stockActual: number;
  stockReservado: number;
  costoPromedio: Prisma.Decimal;
  activa: boolean;
  productoId: number;
  productoCodigo: string;
  productoNombre: string;
  productoActivo: boolean;
  manejaVariantes: boolean;
}

export interface DatosMovimiento {
  varianteId: number;
  usuarioId: number;
  tipo: TipoMovimiento;
  cantidad: number;
  costoUnitario: Prisma.Decimal | null;
  stockResultante: number;
  motivo: string | null;
  pedidoId: number | null;
  origen: Origen;
}

const OPCIONES_TRANSACCION = { maxWait: 10000, timeout: 15000 };

@Injectable()
export class MovimientosRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(operacion, OPCIONES_TRANSACCION);
  }

  bloquearVariantes(tx: Transaccion, ids: number[]): Promise<VarianteBloqueada[]> {
    return tx.$queryRaw<VarianteBloqueada[]>`
      SELECT
        v.id,
        v.nombre,
        v.stock_actual AS "stockActual",
        v.stock_reservado AS "stockReservado",
        v.costo_promedio AS "costoPromedio",
        v.activo AS "activa",
        p.id AS "productoId",
        p.codigo AS "productoCodigo",
        p.nombre AS "productoNombre",
        p.activo AS "productoActivo",
        p.maneja_variantes AS "manejaVariantes"
      FROM variantes v
      JOIN productos p ON p.id = v.producto_id
      WHERE v.id = ANY(${ids})
      ORDER BY v.id
      FOR UPDATE OF v`;
  }

  async actualizarStock(
    tx: Transaccion,
    varianteId: number,
    stockActual: number,
    costoPromedio: Prisma.Decimal,
  ): Promise<void> {
    await tx.variante.update({
      where: { id: varianteId },
      data: { stockActual, costoPromedio },
    });
  }

  crearMovimiento(tx: Transaccion, datos: DatosMovimiento): Promise<MovimientoInventario> {
    return tx.movimientoInventario.create({ data: datos });
  }
}
