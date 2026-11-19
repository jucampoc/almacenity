import type {
  CuartoConCajas,
  SolicitudAsignarUbicacion,
  UbicacionConConteo,
} from '@almacenity/tipos';

const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function normalizarTextoUbicacion(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ');
}

export function normalizarUbicacion(
  solicitud: SolicitudAsignarUbicacion,
): SolicitudAsignarUbicacion {
  return {
    cuarto: normalizarTextoUbicacion(solicitud.cuarto),
    caja: normalizarTextoUbicacion(solicitud.caja),
  };
}

export function ordenarUbicaciones(ubicaciones: UbicacionConConteo[]): UbicacionConConteo[] {
  return [...ubicaciones].sort(function (a, b) {
    return ORDEN_NATURAL.compare(a.cuarto, b.cuarto) || ORDEN_NATURAL.compare(a.caja, b.caja);
  });
}

export function ordenarCuartos(cuartos: CuartoConCajas[]): CuartoConCajas[] {
  return [...cuartos].sort(function (a, b) {
    return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
  });
}
