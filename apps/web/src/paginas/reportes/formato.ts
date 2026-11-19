import { formatearFecha } from '../../utilidades/fechas';

const FORMATO_MARGEN = new Intl.NumberFormat('es-CO', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const MARGEN_NO_CALCULABLE = 'No calculable';

export function formatearDia(fecha: string): string {
  return formatearFecha(`${fecha}T12:00:00.000-05:00`);
}

export function formatearMargen(margen: number | null): string {
  return margen === null ? MARGEN_NO_CALCULABLE : FORMATO_MARGEN.format(margen);
}

export function describirLineasSinCosto(cantidad: number): string {
  return cantidad === 1
    ? '1 línea vendida tiene costo unitario $ 0; la utilidad puede estar sobrestimada.'
    : `${cantidad} líneas vendidas tienen costo unitario $ 0; la utilidad puede estar sobrestimada.`;
}

const FORMATO_ENTERO = new Intl.NumberFormat('es-CO');

export const SIN_VARIANTE = 'Sin variante';

export function formatearUnidades(unidades: number): string {
  return unidades === 1 ? '1 unidad' : `${FORMATO_ENTERO.format(unidades)} unidades`;
}

export function describirCantidadFacturas(cantidad: number): string {
  return cantidad === 1 ? '1 factura' : `${FORMATO_ENTERO.format(cantidad)} facturas`;
}
