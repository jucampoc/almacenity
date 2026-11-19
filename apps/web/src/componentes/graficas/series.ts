export type SerieGrafica = 'ventas' | 'creditos' | 'costos' | 'utilidad' | 'perdida' | 'unidades';

export interface EstiloSerie {
  nombre: string;
  fondo: string;
  borde: string;
}

export const SERIES: Record<SerieGrafica, EstiloSerie> = {
  ventas: { nombre: 'Ventas', fondo: 'bg-primario', borde: 'border-primario' },
  creditos: { nombre: 'Devoluciones', fondo: 'bg-texto-suave', borde: 'border-texto-suave' },
  costos: { nombre: 'Costo', fondo: 'bg-advertencia', borde: 'border-advertencia' },
  utilidad: { nombre: 'Utilidad', fondo: 'bg-exito', borde: 'border-exito' },
  perdida: { nombre: 'Pérdida', fondo: 'bg-peligro', borde: 'border-peligro' },
  unidades: { nombre: 'Unidades entregadas', fondo: 'bg-informacion', borde: 'border-informacion' },
};

export const CLASE_ANIMACION_BARRA =
  'origin-left motion-safe:animate-crecer-barra motion-reduce:animate-none';
export const CLASE_ANIMACION_COLUMNA =
  'origin-bottom motion-safe:animate-crecer-columna motion-reduce:animate-none';

export function proporcion(valor: number, maximo: number): number {
  return maximo > 0 ? (Math.abs(valor) / maximo) * 100 : 0;
}

export function maximoAbsoluto(valores: number[]): number {
  return valores.reduce(function (maximo, valor) {
    return Math.max(maximo, Math.abs(valor));
  }, 0);
}
