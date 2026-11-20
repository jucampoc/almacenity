import type { Permiso } from '@almacenity/tipos';

export type VistaCobros = 'facturas' | 'transferencias' | 'efectivo' | 'cuadres' | 'excepciones';

export interface DefinicionVistaCobros {
  vista: VistaCobros;
  etiqueta: string;
  permisos: Permiso[];
}

export const RUTA_COBROS = '/cobros';

export const VISTAS_COBROS: DefinicionVistaCobros[] = [
  {
    vista: 'facturas',
    etiqueta: 'Facturas por cobrar',
    permisos: ['cobros.registrar', 'cobros.ver_todos'],
  },
  { vista: 'transferencias', etiqueta: 'Transferencias pendientes', permisos: ['pagos.confirmar'] },
  { vista: 'efectivo', etiqueta: 'Efectivo pendiente de cuadre', permisos: ['cuadres.registrar'] },
  { vista: 'cuadres', etiqueta: 'Historial de cuadres', permisos: ['cuadres.registrar'] },
  {
    vista: 'excepciones',
    etiqueta: 'Excepciones de pagos',
    permisos: ['pagos.resolver_anulados'],
  },
];

export function rutaVistaCobros(vista: VistaCobros): string {
  return `${RUTA_COBROS}/${vista}`;
}
