import type { EnlacesTienda } from '@almacenity/tipos';
import { solicitar } from './cliente';

export const clavesEnlaces = {
  tienda: ['inventario', 'enlaces-tienda'] as const,
};

export function obtenerEnlacesTienda(): Promise<EnlacesTienda> {
  return solicitar<EnlacesTienda>('/inventario/enlaces-tienda');
}
