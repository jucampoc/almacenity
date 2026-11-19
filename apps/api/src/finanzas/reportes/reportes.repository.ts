import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ZONA_HORARIA } from '../../comun/fechas/zona-horaria';
import { PrismaService } from '../../prisma/prisma.service';

export interface FilaVentasDelDia {
  fecha: string;
  cantidad: number;
  total: Prisma.Decimal;
}

@Injectable()
export class ReportesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ventasPorDia(desde: Date, hasta: Date): Promise<FilaVentasDelDia[]> {
    const filas = await this.prisma.$queryRaw<FilaVentasDelDia[]>`
      SELECT to_char(fecha AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             count(*)::int AS cantidad,
             sum(total) AS total
      FROM facturas
      WHERE estado <> 'anulada'
        AND fecha >= ${desde}
        AND fecha < ${hasta}
      GROUP BY 1
      ORDER BY 1`;
    return filas.map(function (fila) {
      return { fecha: fila.fecha, cantidad: fila.cantidad, total: new Prisma.Decimal(fila.total) };
    });
  }
}
