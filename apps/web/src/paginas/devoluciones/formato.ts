import type { EstadoDevolucion, ResumenDevolucion } from '@almacenity/tipos';
import type { VarianteEtiqueta } from '../../componentes/Etiqueta';

export const ESTADOS_DEVOLUCION_ETIQUETA: Record<
  EstadoDevolucion,
  { etiqueta: string; variante: VarianteEtiqueta }
> = {
  pendiente: { etiqueta: 'Pendiente', variante: 'advertencia' },
  aprobada: { etiqueta: 'Aprobada', variante: 'exito' },
  rechazada: { etiqueta: 'Rechazada', variante: 'peligro' },
};

export function describirUnidades(cantidad: number): string {
  return cantidad === 1 ? '1 unidad' : `${cantidad} unidades`;
}

export function describirProducto(linea: ResumenDevolucion['linea']): string {
  const codigo = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  const nombre = linea.variante ? `${linea.nombre} (${linea.variante})` : linea.nombre;
  return `${codigo} · ${nombre}`;
}
