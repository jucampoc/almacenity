import { OPCIONES_TRANSACCION_LARGA } from '../../comun/configuracion/esperas-postgresql';
import { Injectable } from '@nestjs/common';
import {
  MovimientoInventario,
  Origen,
  Prisma,
  TipoMovimiento,
} from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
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

const INCLUSION_HISTORIAL = {
  variante: { select: { id: true, nombre: true } },
  usuario: { select: { id: true, nombre: true } },
} satisfies Prisma.MovimientoInventarioInclude;

export type MovimientoConRelaciones = Prisma.MovimientoInventarioGetPayload<{
  include: typeof INCLUSION_HISTORIAL;
}>;

export interface ProductoHistorial {
  id: number;
  manejaVariantes: boolean;
  variantes: { id: number }[];
}

export interface ConsultaHistorial {
  varianteIds: number[];
  tipo?: TipoMovimiento;
  fecha: { gte?: Date; lt?: Date };
  cursor: { fecha: Date; id: number } | null;
  cantidad: number;
}

export function bloquearVariantesPorId(
  tx: Transaccion,
  ids: number[],
): Promise<VarianteBloqueada[]> {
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
    WHERE v.empresa_id = ${empresaExigida()} AND v.id = ANY(${ids})
    ORDER BY v.id
    FOR UPDATE OF v`;
}

@Injectable()
export class MovimientosRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion, OPCIONES_TRANSACCION_LARGA);
  }

  bloquearVariantes(tx: Transaccion, ids: number[]): Promise<VarianteBloqueada[]> {
    return bloquearVariantesPorId(tx, ids);
  }

  async actualizarStock(
    tx: Transaccion,
    varianteId: number,
    stockActual: number,
    costoPromedio: Prisma.Decimal,
  ): Promise<void> {
    await tx.variante.update({
      where: { id: varianteId, empresaId: empresaExigida() },
      data: { stockActual, costoPromedio },
    });
  }

  crearMovimiento(tx: Transaccion, datos: DatosMovimiento): Promise<MovimientoInventario> {
    return tx.movimientoInventario.create({ data: { ...datos, empresaId: empresaExigida() } });
  }

  buscarProductoHistorial(id: number): Promise<ProductoHistorial | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: { id: true, manejaVariantes: true, variantes: { select: { id: true } } },
      });
    });
  }

  listarHistorial(consulta: ConsultaHistorial): Promise<MovimientoConRelaciones[]> {
    const condiciones: Prisma.MovimientoInventarioWhereInput[] = [
      { empresaId: empresaExigida() },
      { varianteId: { in: consulta.varianteIds } },
      { fecha: consulta.fecha },
    ];
    if (consulta.tipo) {
      condiciones.push({ tipo: consulta.tipo });
    }
    if (consulta.cursor) {
      condiciones.push({
        OR: [
          { fecha: { lt: consulta.cursor.fecha } },
          { fecha: consulta.cursor.fecha, id: { lt: consulta.cursor.id } },
        ],
      });
    }
    return this.prisma.enEmpresa(function (tx) {
      return tx.movimientoInventario.findMany({
        where: { AND: condiciones },
        include: INCLUSION_HISTORIAL,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        take: consulta.cantidad,
      });
    });
  }
}
