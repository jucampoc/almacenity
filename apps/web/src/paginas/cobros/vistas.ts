import type { Permiso } from '@almacenity/tipos';

export type VistaCobros = 'facturas' | 'historial';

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
  {
    vista: 'historial',
    etiqueta: 'Historial de cobros',
    permisos: ['cobros.registrar', 'cobros.ver_todos', 'pagos.confirmar'],
  },
];

export const VISTAS_RETIRADAS_COBROS = ['efectivo', 'cuadres', 'excepciones'];

export const PARAMETRO_MOSTRAR_HISTORIAL = 'mostrar';
export const MOSTRAR_TRANSFERENCIAS_PENDIENTES = 'transferencias';

export function rutaVistaCobros(vista: VistaCobros): string {
  return vista === 'facturas' ? RUTA_COBROS : `${RUTA_COBROS}/${vista}`;
}
