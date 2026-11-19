import { Injectable } from '@nestjs/common';
import { LIMITE_REPORTE_PRODUCTOS, TRAMOS_CARTERA } from '@almacenity/tipos';
import type {
  FiltroReporteVentas,
  ReporteCartera,
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
  UtilidadDelDia,
} from '@almacenity/tipos';
import { fechaEnZona } from '../../comun/fechas/zona-horaria';
import { Prisma } from '../../generated/prisma/client';
import { rangoFechas } from '../../inventario/movimientos/historial';
import { ReportesRepository } from './reportes.repository';

const DECIMALES_MARGEN = 4;

interface AcumuladoDia {
  ventas: Prisma.Decimal;
  creditos: Prisma.Decimal;
  costo: Prisma.Decimal;
}

function cero(): AcumuladoDia {
  return {
    ventas: new Prisma.Decimal(0),
    creditos: new Prisma.Decimal(0),
    costo: new Prisma.Decimal(0),
  };
}

function aUtilidadDelDia(fecha: string, dia: AcumuladoDia): UtilidadDelDia {
  const netas = dia.ventas.minus(dia.creditos);
  return {
    fecha,
    ventasBrutas: dia.ventas.toNumber(),
    creditosAprobados: dia.creditos.toNumber(),
    ventasNetas: netas.toNumber(),
    costoVendido: dia.costo.toNumber(),
    utilidadBruta: netas.minus(dia.costo).toNumber(),
  };
}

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

  async utilidad(filtro: FiltroReporteVentas): Promise<ReporteUtilidad> {
    const rango = rangoFechas(filtro.desde, filtro.hasta);
    const desde = rango.gte as Date;
    const hasta = rango.lt as Date;
    const [ventas, creditos] = await Promise.all([
      this.repositorio.ventasEntregadasPorDia(desde, hasta),
      this.repositorio.creditosAprobadosPorDia(desde, hasta),
    ]);
    const dias = new Map<string, AcumuladoDia>();
    const total = cero();
    let lineasSinCosto = 0;
    for (const fila of ventas) {
      const dia = dias.get(fila.fecha) ?? cero();
      dia.ventas = dia.ventas.plus(fila.ventas);
      dia.costo = dia.costo.plus(fila.costo);
      dias.set(fila.fecha, dia);
      total.ventas = total.ventas.plus(fila.ventas);
      total.costo = total.costo.plus(fila.costo);
      lineasSinCosto += fila.lineasSinCosto;
    }
    for (const fila of creditos) {
      const dia = dias.get(fila.fecha) ?? cero();
      dia.creditos = dia.creditos.plus(fila.creditos);
      dias.set(fila.fecha, dia);
      total.creditos = total.creditos.plus(fila.creditos);
    }
    const netas = total.ventas.minus(total.creditos);
    const utilidad = netas.minus(total.costo);
    return {
      desde: filtro.desde,
      hasta: filtro.hasta,
      ventasBrutas: total.ventas.toNumber(),
      creditosAprobados: total.creditos.toNumber(),
      ventasNetas: netas.toNumber(),
      costoVendido: total.costo.toNumber(),
      utilidadBruta: utilidad.toNumber(),
      margen: netas.greaterThan(0)
        ? utilidad
            .dividedBy(netas)
            .toDecimalPlaces(DECIMALES_MARGEN, Prisma.Decimal.ROUND_HALF_UP)
            .toNumber()
        : null,
      lineasSinCosto,
      dias: [...dias.keys()].sort().map(function (fecha) {
        return aUtilidadDelDia(fecha, dias.get(fecha) as AcumuladoDia);
      }),
    };
  }

  async cartera(): Promise<ReporteCartera> {
    const fechaCorte = fechaEnZona(new Date());
    const filas = await this.repositorio.carteraPorTramo(fechaCorte);
    const porTramo = new Map(
      filas.map(function (fila) {
        return [fila.tramo, fila] as const;
      }),
    );
    let cantidad = 0;
    let saldo = new Prisma.Decimal(0);
    const tramos = TRAMOS_CARTERA.map(function (tramo) {
      const fila = porTramo.get(tramo);
      const cantidadTramo = fila ? fila.cantidad : 0;
      const saldoTramo = fila ? fila.saldo : new Prisma.Decimal(0);
      cantidad += cantidadTramo;
      saldo = saldo.plus(saldoTramo);
      return { tramo, cantidad: cantidadTramo, saldo: saldoTramo.toNumber() };
    });
    return { fechaCorte, cantidad, saldo: saldo.toNumber(), tramos };
  }

  async productos(filtro: FiltroReporteVentas): Promise<ReporteProductos> {
    const rango = rangoFechas(filtro.desde, filtro.hasta);
    const filas = await this.repositorio.productosEntregados(
      rango.gte as Date,
      rango.lt as Date,
      LIMITE_REPORTE_PRODUCTOS,
    );
    return {
      desde: filtro.desde,
      hasta: filtro.hasta,
      limite: LIMITE_REPORTE_PRODUCTOS,
      total: filas.length > 0 ? filas[0].total : 0,
      productos: filas.map(function (fila, indice) {
        return {
          posicion: indice + 1,
          producto: { codigo: fila.productoCodigo, nombre: fila.productoNombre },
          variante: fila.manejaVariantes
            ? { codigo: fila.varianteCodigo, nombre: fila.varianteNombre }
            : null,
          unidadesEntregadas: fila.unidades,
          ventasBrutas: fila.ventas.toNumber(),
        };
      }),
    };
  }
}
