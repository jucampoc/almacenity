import { Injectable } from '@nestjs/common';
import type { FiltroAlertas } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';

export interface FilaAlerta {
  varianteId: number;
  varianteNombre: string;
  stockActual: number;
  stockReservado: number;
  stockMinimo: number;
  costoPromedio: Prisma.Decimal;
  productoId: number;
  productoCodigo: string;
  productoNombre: string;
  manejaVariantes: boolean;
  categoriaId: number;
  categoriaNombre: string;
  ubicacionId: number | null;
  cuarto: string | null;
  caja: string | null;
  fotoUrl: string | null;
  fotoMiniatura: string | null;
}

export interface FilaResumenAlertas {
  total: number;
  agotadas: number;
}

const CONDICIONES_BASE = [
  Prisma.sql`v.activo`,
  Prisma.sql`p.activo`,
  Prisma.sql`v.stock_minimo > 0`,
  Prisma.sql`(v.stock_actual - v.stock_reservado) < v.stock_minimo`,
];

export function patronBusqueda(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
}

export function condicionesAlertas(filtro: FiltroAlertas): Prisma.Sql {
  const condiciones = [...CONDICIONES_BASE];
  if (filtro.categoriaId !== undefined) {
    condiciones.push(Prisma.sql`p.categoria_id = ${filtro.categoriaId}`);
  }
  const busqueda = filtro.busqueda?.trim();
  if (busqueda) {
    const patron = patronBusqueda(busqueda);
    condiciones.push(
      Prisma.sql`(p.nombre ILIKE ${patron} OR p.codigo ILIKE ${patron} OR v.codigo ILIKE ${patron})`,
    );
  }
  return Prisma.join(condiciones, ' AND ');
}

@Injectable()
export class AlertasStockRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarAlertas(filtro: FiltroAlertas): Promise<FilaAlerta[]> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaAlerta[]>`
      SELECT
        v.id AS "varianteId",
        v.nombre AS "varianteNombre",
        v.stock_actual AS "stockActual",
        v.stock_reservado AS "stockReservado",
        v.stock_minimo AS "stockMinimo",
        v.costo_promedio AS "costoPromedio",
        p.id AS "productoId",
        p.codigo AS "productoCodigo",
        p.nombre AS "productoNombre",
        p.maneja_variantes AS "manejaVariantes",
        c.id AS "categoriaId",
        c.nombre AS "categoriaNombre",
        u.id AS "ubicacionId",
        u.cuarto,
        u.caja,
        f.url AS "fotoUrl",
        f.url_miniatura AS "fotoMiniatura"
      FROM variantes v
      JOIN productos p ON p.id = v.producto_id
      JOIN categorias c ON c.id = p.categoria_id
      LEFT JOIN ubicaciones u ON u.id = p.ubicacion_id
      LEFT JOIN LATERAL (
        SELECT pf.url, pf.url_miniatura
        FROM producto_fotos pf
        WHERE pf.producto_id = p.id AND pf.principal
        ORDER BY pf.id
        LIMIT 1
      ) f ON true
      WHERE v.empresa_id = ${empresaId} AND ${condicionesAlertas(filtro)}
    `;
    });
  }

  async contarAlertas(): Promise<FilaResumenAlertas> {
    const empresaId = empresaExigida();
    const [fila] = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<FilaResumenAlertas[]>`
      SELECT
        COUNT(*)::int AS total,
        (COUNT(*) FILTER (WHERE v.stock_actual - v.stock_reservado <= 0))::int AS agotadas
      FROM variantes v
      JOIN productos p ON p.id = v.producto_id
      WHERE v.empresa_id = ${empresaId} AND ${condicionesAlertas({})}
    `;
    });
    return fila;
  }
}
