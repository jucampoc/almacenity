import { ConflictException, Injectable } from '@nestjs/common';
import type { ErrorStockInsuficiente, LineaSinStock } from '@almacenity/tipos';
import type { Transaccion, VarianteBloqueada } from '../movimientos/movimientos.repository';
import { nombreVariante } from '../movimientos/movimientos.service';
import { ReservasRepository } from './reservas.repository';

export interface LineaReserva {
  varianteId: number;
  cantidad: number;
}

export const MENSAJE_STOCK_INSUFICIENTE = 'Algunos productos no tienen stock suficiente';

export class StockInsuficienteException extends ConflictException {
  constructor(readonly lineas: LineaSinStock[]) {
    const cuerpo: ErrorStockInsuficiente = {
      statusCode: 409,
      message: MENSAJE_STOCK_INSUFICIENTE,
      error: 'Conflict',
      lineas,
    };
    super(cuerpo);
  }
}

export function acumularLineas(lineas: LineaReserva[]): Map<number, number> {
  const acumuladas = new Map<number, number>();
  const ordenadas = [...lineas].sort(function (a, b) {
    return a.varianteId - b.varianteId;
  });
  for (const linea of ordenadas) {
    acumuladas.set(linea.varianteId, (acumuladas.get(linea.varianteId) ?? 0) + linea.cantidad);
  }
  return acumuladas;
}

function buscar(bloqueadas: VarianteBloqueada[], varianteId: number): VarianteBloqueada | null {
  return (
    bloqueadas.find(function (variante) {
      return variante.id === varianteId;
    }) ?? null
  );
}

function validarLinea(
  variante: VarianteBloqueada | null,
  varianteId: number,
  solicitado: number,
): LineaSinStock | null {
  if (!variante || !variante.activa || !variante.productoActivo) {
    return {
      varianteId,
      nombre: variante ? nombreVariante(variante) : `Variante ${varianteId}`,
      solicitado,
      disponible: 0,
      motivo: 'no_disponible',
    };
  }
  const disponible = Math.max(0, variante.stockActual - variante.stockReservado);
  if (solicitado > disponible) {
    return {
      varianteId,
      nombre: nombreVariante(variante),
      solicitado,
      disponible,
      motivo: 'stock',
    };
  }
  return null;
}

function validarLiberacion(
  variante: VarianteBloqueada | null,
  varianteId: number,
  cantidad: number,
): void {
  if (!variante) {
    throw new Error(`No se puede liberar la reserva de la variante ${varianteId}: no existe`);
  }
  const restante = variante.stockReservado - cantidad;
  if (restante < 0) {
    throw new Error(
      `Liberar ${cantidad} unidades de la variante ${varianteId} dejaría el reservado en ${restante}`,
    );
  }
}

@Injectable()
export class ReservasService {
  constructor(private readonly repositorio: ReservasRepository) {}

  async ajustar(tx: Transaccion, ajustes: LineaReserva[]): Promise<VarianteBloqueada[]> {
    const acumuladas = new Map(
      [...acumularLineas(ajustes)].filter(function ([, cantidad]) {
        return cantidad !== 0;
      }),
    );
    if (acumuladas.size === 0) {
      return [];
    }
    const bloqueadas = await this.repositorio.bloquearVariantes(tx, [...acumuladas.keys()]);
    const fallidas: LineaSinStock[] = [];
    for (const [varianteId, cantidad] of acumuladas) {
      const variante = buscar(bloqueadas, varianteId);
      if (cantidad < 0) {
        validarLiberacion(variante, varianteId, -cantidad);
        continue;
      }
      const fallida = validarLinea(variante, varianteId, cantidad);
      if (fallida) {
        fallidas.push(fallida);
      }
    }
    if (fallidas.length > 0) {
      throw new StockInsuficienteException(fallidas);
    }
    for (const [varianteId, cantidad] of acumuladas) {
      const variante = buscar(bloqueadas, varianteId) as VarianteBloqueada;
      variante.stockReservado += cantidad;
      await this.repositorio.actualizarReservado(tx, varianteId, variante.stockReservado);
    }
    return bloqueadas;
  }

  reservar(tx: Transaccion, lineas: LineaReserva[]): Promise<VarianteBloqueada[]> {
    return this.ajustar(tx, lineas);
  }

  async liberar(tx: Transaccion, lineas: LineaReserva[]): Promise<void> {
    await this.ajustar(
      tx,
      lineas.map(function (linea) {
        return { varianteId: linea.varianteId, cantidad: -linea.cantidad };
      }),
    );
  }
}
