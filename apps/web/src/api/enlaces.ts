import type {
  CambioSubdominioPropio,
  EnlacesTienda,
  PaginaBienvenidaEditable,
  PaginaBienvenidaPublica,
  SolicitudPaginaBienvenida,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_ENLACES = '/inventario/enlaces-tienda';
const RUTA_PAGINA_BIENVENIDA = '/inventario/pagina-bienvenida';

export const clavesEnlaces = {
  tienda: ['inventario', 'enlaces-tienda'] as const,
  bienvenida: ['inventario', 'pagina-bienvenida'] as const,
  bienvenidaPublica: ['catalogo', 'bienvenida'] as const,
};

export function obtenerEnlacesTienda(): Promise<EnlacesTienda> {
  return solicitar<EnlacesTienda>(RUTA_ENLACES);
}

export function cambiarSubdominioPropio(subdominio: string): Promise<CambioSubdominioPropio> {
  return solicitar<CambioSubdominioPropio>(`${RUTA_ENLACES}/subdominio`, {
    metodo: 'PATCH',
    cuerpo: { subdominio },
  });
}

export function obtenerBienvenida(): Promise<PaginaBienvenidaEditable> {
  return solicitar<PaginaBienvenidaEditable>(RUTA_PAGINA_BIENVENIDA);
}

export function guardarBienvenida(
  cuerpo: SolicitudPaginaBienvenida,
): Promise<PaginaBienvenidaEditable> {
  return solicitar<PaginaBienvenidaEditable>(RUTA_PAGINA_BIENVENIDA, { metodo: 'PUT', cuerpo });
}

export function subirLogoBienvenida(archivo: File): Promise<PaginaBienvenidaEditable> {
  const cuerpo = new FormData();
  cuerpo.append('logo', archivo);
  return solicitar<PaginaBienvenidaEditable>(`${RUTA_PAGINA_BIENVENIDA}/logo`, {
    metodo: 'POST',
    cuerpo,
  });
}

export function quitarLogoBienvenida(): Promise<PaginaBienvenidaEditable> {
  return solicitar<PaginaBienvenidaEditable>(`${RUTA_PAGINA_BIENVENIDA}/logo`, {
    metodo: 'DELETE',
  });
}

export function obtenerBienvenidaPublica(): Promise<PaginaBienvenidaPublica> {
  return solicitar<PaginaBienvenidaPublica>('/catalogo/bienvenida');
}
