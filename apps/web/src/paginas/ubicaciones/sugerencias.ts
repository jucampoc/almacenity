import type { SolicitudAsignarUbicacion, UbicacionResumen } from '@almacenity/tipos';

const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function clave(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ').toLowerCase();
}

function unicosOrdenados(textos: string[]): string[] {
  const vistos = new Map<string, string>();
  for (const texto of textos) {
    if (!vistos.has(clave(texto))) {
      vistos.set(clave(texto), texto);
    }
  }
  return [...vistos.values()].sort(ORDEN_NATURAL.compare);
}

export function sugerirCuartos(ubicaciones: UbicacionResumen[]): string[] {
  return unicosOrdenados(
    ubicaciones.map(function (ubicacion) {
      return ubicacion.cuarto;
    }),
  );
}

export function sugerirCajas(ubicaciones: UbicacionResumen[], cuarto: string): string[] {
  const buscado = clave(cuarto);
  if (!buscado) {
    return [];
  }
  return unicosOrdenados(
    ubicaciones
      .filter(function (ubicacion) {
        return clave(ubicacion.cuarto) === buscado;
      })
      .map(function (ubicacion) {
        return ubicacion.caja;
      }),
  );
}

export function textoUbicacion(ubicacion: SolicitudAsignarUbicacion): string {
  return `${ubicacion.cuarto} · ${ubicacion.caja}`;
}
