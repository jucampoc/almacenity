import type { SolicitudAsignarUbicacion } from '@almacenity/tipos';

const CLAVE_ULTIMA_UBICACION = 'almacenity.ultima-ubicacion';

export function leerUltimaUbicacion(): SolicitudAsignarUbicacion | null {
  try {
    const texto = sessionStorage.getItem(CLAVE_ULTIMA_UBICACION);
    if (!texto) {
      return null;
    }
    const valor = JSON.parse(texto) as Partial<SolicitudAsignarUbicacion>;
    return typeof valor.cuarto === 'string' && typeof valor.caja === 'string'
      ? { cuarto: valor.cuarto, caja: valor.caja }
      : null;
  } catch {
    return null;
  }
}

export function guardarUltimaUbicacion(ubicacion: SolicitudAsignarUbicacion): void {
  try {
    sessionStorage.setItem(CLAVE_ULTIMA_UBICACION, JSON.stringify(ubicacion));
  } catch {
    return;
  }
}
