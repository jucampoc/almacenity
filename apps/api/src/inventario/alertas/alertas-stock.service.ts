import { Injectable } from '@nestjs/common';
import type { AlertaStock, FiltroAlertas, ResumenAlertas } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { AlertasStockRepository, type FilaAlerta } from './alertas-stock.repository';

const ORDEN_NOMBRES = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function aAlerta(fila: FilaAlerta): AlertaStock {
  const stockDisponible = fila.stockActual - fila.stockReservado;
  const faltante = fila.stockMinimo - stockDisponible;
  const costoPromedio = new Prisma.Decimal(fila.costoPromedio);
  return {
    varianteId: fila.varianteId,
    producto: {
      id: fila.productoId,
      codigo: fila.productoCodigo,
      nombre: fila.productoNombre,
      fotoPrincipal:
        fila.fotoUrl && fila.fotoMiniatura
          ? { url: fila.fotoUrl, urlMiniatura: fila.fotoMiniatura }
          : null,
      ubicacion:
        fila.ubicacionId !== null && fila.cuarto !== null && fila.caja !== null
          ? { id: fila.ubicacionId, cuarto: fila.cuarto, caja: fila.caja }
          : null,
      categoria: { id: fila.categoriaId, nombre: fila.categoriaNombre },
    },
    variante: fila.manejaVariantes ? fila.varianteNombre : null,
    stockActual: fila.stockActual,
    stockReservado: fila.stockReservado,
    stockDisponible,
    stockMinimo: fila.stockMinimo,
    faltante,
    agotado: stockDisponible <= 0,
    costoPromedio: costoPromedio.toNumber(),
    valorReposicion: costoPromedio
      .times(faltante)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toNumber(),
  };
}

export function compararAlertas(a: AlertaStock, b: AlertaStock): number {
  if (a.agotado !== b.agotado) {
    return a.agotado ? -1 : 1;
  }
  const proporcion = a.stockDisponible * b.stockMinimo - b.stockDisponible * a.stockMinimo;
  if (proporcion !== 0) {
    return proporcion;
  }
  return (
    ORDEN_NOMBRES.compare(a.producto.nombre, b.producto.nombre) ||
    ORDEN_NOMBRES.compare(a.variante ?? '', b.variante ?? '')
  );
}

@Injectable()
export class AlertasStockService {
  constructor(private readonly repositorio: AlertasStockRepository) {}

  async listarAlertas(filtro: FiltroAlertas): Promise<AlertaStock[]> {
    const filas = await this.repositorio.listarAlertas(filtro);
    return filas.map(aAlerta).sort(compararAlertas);
  }

  obtenerResumen(): Promise<ResumenAlertas> {
    return this.repositorio.contarAlertas();
  }
}
