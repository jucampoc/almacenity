import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ZONA_HORARIA } from '../../comun/fechas/zona-horaria';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';

export interface FilaVentasDelDia {
  fecha: string;
  cantidad: number;
  total: Prisma.Decimal;
}

export interface FilaVentasEntregadasDelDia {
  fecha: string;
  ventas: Prisma.Decimal;
  costo: Prisma.Decimal;
  lineasSinCosto: number;
}

export interface FilaCreditosDelDia {
  fecha: string;
  creditos: Prisma.Decimal;
}

export interface FilaTramoCartera {
  tramo: string;
  cantidad: number;
  saldo: Prisma.Decimal;
}

export interface FilaProductoEntregado {
  productoCodigo: string;
  productoNombre: string;
  manejaVariantes: boolean;
  varianteCodigo: string | null;
  varianteNombre: string;
  unidades: number;
  ventas: Prisma.Decimal;
  total: number;
}

@Injectable()
export class ReportesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ventasPorDia(desde: Date, hasta: Date): Promise<FilaVentasDelDia[]> {
    const empresaId = empresaExigida();
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaVentasDelDia[]>`
      SELECT to_char(fecha AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             count(*)::int AS cantidad,
             sum(total) AS total
      FROM facturas
      WHERE empresa_id = ${empresaId}
        AND estado <> 'anulada'
        AND fecha >= ${desde}
        AND fecha < ${hasta}
      GROUP BY 1
      ORDER BY 1`;
    });
    return filas.map(function (fila) {
      return { fecha: fila.fecha, cantidad: fila.cantidad, total: new Prisma.Decimal(fila.total) };
    });
  }

  async ventasEntregadasPorDia(desde: Date, hasta: Date): Promise<FilaVentasEntregadasDelDia[]> {
    const empresaId = empresaExigida();
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaVentasEntregadasDelDia[]>`
      SELECT to_char(p.fecha_entrega AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             sum(d.cantidad * d.precio_unitario) AS ventas,
             sum(d.cantidad * d.costo_unitario) AS costo,
             (count(*) FILTER (WHERE d.costo_unitario = 0))::int AS "lineasSinCosto"
      FROM pedidos p
      JOIN facturas f ON f.empresa_id = p.empresa_id AND f.pedido_id = p.id
      JOIN pedido_detalles d ON d.empresa_id = p.empresa_id AND d.pedido_id = p.id
      WHERE p.empresa_id = ${empresaId}
        AND p.estado = 'entregado'
        AND f.estado <> 'anulada'
        AND p.fecha_entrega >= ${desde}
        AND p.fecha_entrega < ${hasta}
      GROUP BY 1
      ORDER BY 1`;
    });
    return filas.map(function (fila) {
      return {
        fecha: fila.fecha,
        ventas: new Prisma.Decimal(fila.ventas),
        costo: new Prisma.Decimal(fila.costo),
        lineasSinCosto: fila.lineasSinCosto,
      };
    });
  }

  async creditosAprobadosPorDia(desde: Date, hasta: Date): Promise<FilaCreditosDelDia[]> {
    const empresaId = empresaExigida();
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaCreditosDelDia[]>`
      SELECT to_char(dv.fecha_resolucion AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             sum(dv.monto_credito) AS creditos
      FROM devoluciones dv
      JOIN pedido_detalles d ON d.empresa_id = dv.empresa_id AND d.id = dv.pedido_detalle_id
      JOIN pedidos p ON p.empresa_id = dv.empresa_id AND p.id = d.pedido_id
      JOIN facturas f ON f.empresa_id = dv.empresa_id AND f.pedido_id = p.id
      WHERE dv.empresa_id = ${empresaId}
        AND dv.estado = 'aprobada'
        AND p.estado = 'entregado'
        AND f.estado <> 'anulada'
        AND dv.fecha_resolucion >= ${desde}
        AND dv.fecha_resolucion < ${hasta}
      GROUP BY 1
      ORDER BY 1`;
    });
    return filas.map(function (fila) {
      return { fecha: fila.fecha, creditos: new Prisma.Decimal(fila.creditos) };
    });
  }

  async carteraPorTramo(fechaCorte: string): Promise<FilaTramoCartera[]> {
    const empresaId = empresaExigida();
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaTramoCartera[]>`
      SELECT CASE
               WHEN dias IS NULL THEN 'sin_vencimiento'
               WHEN dias <= 0 THEN 'por_vencer'
               WHEN dias <= 30 THEN 'vencida_1_30'
               WHEN dias <= 60 THEN 'vencida_31_60'
               WHEN dias <= 90 THEN 'vencida_61_90'
               ELSE 'vencida_mas_90'
             END AS tramo,
             count(*)::int AS cantidad,
             sum(saldo) AS saldo
      FROM (
        SELECT saldo,
               ${fechaCorte}::date - (fecha_vencimiento AT TIME ZONE ${ZONA_HORARIA})::date AS dias
        FROM facturas
        WHERE empresa_id = ${empresaId}
          AND estado <> 'anulada'
          AND saldo > 0
      ) AS facturas_con_saldo
      GROUP BY 1`;
    });
    return filas.map(function (fila) {
      return { tramo: fila.tramo, cantidad: fila.cantidad, saldo: new Prisma.Decimal(fila.saldo) };
    });
  }

  async productosEntregados(
    desde: Date,
    hasta: Date,
    limite: number,
  ): Promise<FilaProductoEntregado[]> {
    const empresaId = empresaExigida();
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaProductoEntregado[]>`
      SELECT pr.codigo AS "productoCodigo",
             pr.nombre AS "productoNombre",
             pr.maneja_variantes AS "manejaVariantes",
             v.codigo AS "varianteCodigo",
             v.nombre AS "varianteNombre",
             sum(d.cantidad)::int AS unidades,
             sum(d.cantidad * d.precio_unitario) AS ventas,
             (count(*) OVER ())::int AS total
      FROM pedidos p
      JOIN facturas f ON f.empresa_id = p.empresa_id AND f.pedido_id = p.id
      JOIN pedido_detalles d ON d.empresa_id = p.empresa_id AND d.pedido_id = p.id
      JOIN variantes v ON v.empresa_id = p.empresa_id AND v.id = d.variante_id
      JOIN productos pr ON pr.empresa_id = p.empresa_id AND pr.id = v.producto_id
      WHERE p.empresa_id = ${empresaId}
        AND p.estado = 'entregado'
        AND f.estado <> 'anulada'
        AND p.fecha_entrega >= ${desde}
        AND p.fecha_entrega < ${hasta}
      GROUP BY v.id, pr.id
      ORDER BY unidades DESC, pr.codigo ASC, v.nombre ASC, v.id ASC
      LIMIT ${limite}`;
    });
    return filas.map(function (fila) {
      return { ...fila, ventas: new Prisma.Decimal(fila.ventas) };
    });
  }
}
