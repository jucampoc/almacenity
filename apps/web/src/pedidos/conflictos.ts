import type { LineaPrecioCambiado, LineaSinStock } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { lineasPrecioCambiado, lineasSinStock, pedidoActualDeConflicto } from '../api/ventas';
import { formatearPesos } from '../utilidades/formato';

export const MAXIMO_NOTA = 500;

export type Conflicto =
  { tipo: 'stock'; lineas: LineaSinStock[] } | { tipo: 'precio'; lineas: LineaPrecioCambiado[] };

export function describirSinStock(linea: LineaSinStock): string {
  if (linea.motivo === 'no_disponible') {
    return `${linea.nombre}: ya no está disponible`;
  }
  return `${linea.nombre}: pediste ${linea.solicitado}, hay ${linea.disponible}`;
}

export function describirPrecio(linea: LineaPrecioCambiado): string {
  const nuevo =
    linea.precioActual === null ? 'sin precio vigente' : formatearPesos(linea.precioActual);
  return `${linea.nombre}: antes ${formatearPesos(linea.precioEsperado)}, ahora ${nuevo}`;
}

export function leerConflicto(error: unknown): Conflicto | null {
  const sinStock = lineasSinStock(error);
  if (sinStock.length > 0) {
    return { tipo: 'stock', lineas: sinStock };
  }
  const precios = lineasPrecioCambiado(error);
  if (precios.length > 0) {
    return { tipo: 'precio', lineas: precios };
  }
  return null;
}

export const MENSAJE_PEDIDO_CAMBIO = 'El pedido cambió mientras lo editabas.';

const ESTADO_CONFLICTO = 409;

export type ErrorEdicion<P> =
  | { tipo: 'version'; pedido: P }
  | { tipo: 'conflicto'; conflicto: Conflicto }
  | { tipo: 'estado'; mensaje: string }
  | { tipo: 'otro'; error: unknown };

export function clasificarErrorEdicion<P extends { version: string }>(
  error: unknown,
): ErrorEdicion<P> {
  const pedido = pedidoActualDeConflicto<P>(error);
  if (pedido) {
    return { tipo: 'version', pedido };
  }
  const conflicto = leerConflicto(error);
  if (conflicto) {
    return { tipo: 'conflicto', conflicto };
  }
  if (error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO) {
    return { tipo: 'estado', mensaje: error.mensajes.join('. ') };
  }
  return { tipo: 'otro', error };
}
