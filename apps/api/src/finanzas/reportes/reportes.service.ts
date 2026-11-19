import { Injectable } from '@nestjs/common';
import type { FiltroReporteVentas, ReporteVentas } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { rangoFechas } from '../../inventario/movimientos/historial';
import { ReportesRepository } from './reportes.repository';

@Injectable()
export class ReportesService {
  constructor(private readonly repositorio: ReportesRepository) {}

  async ventas(filtro: FiltroReporteVentas): Promise<ReporteVentas> {
    const rango = rangoFechas(filtro.desde, filtro.hasta);
    const filas = await this.repositorio.ventasPorDia(rango.gte as Date, rango.lt as Date);
    let cantidad = 0;
    let total = new Prisma.Decimal(0);
    for (const fila of filas) {
      cantidad += fila.cantidad;
      total = total.plus(fila.total);
    }
    return {
      desde: filtro.desde,
      hasta: filtro.hasta,
      cantidad,
      total: total.toNumber(),
      dias: filas.map(function (fila) {
        return { fecha: fila.fecha, cantidad: fila.cantidad, total: fila.total.toNumber() };
      }),
    };
  }
}
