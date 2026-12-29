import type { LineaCarrito } from './lineas';

export const CLAVE_CARRITO = 'almacenity.carrito';
export const CLAVE_CARRITO_MAYORISTA = 'almacenity.carrito.mayorista';
export const VERSION_CARRITO = 1;

interface CarritoGuardado {
  version: number;
  lineas: LineaCarrito[];
}

export function esLineaCarrito(valor: unknown): valor is LineaCarrito {
  if (valor === null || typeof valor !== 'object') {
    return false;
  }
  const linea = valor as Record<string, unknown>;
  return (
    typeof linea.varianteId === 'number' &&
    typeof linea.productoId === 'number' &&
    typeof linea.nombre === 'string' &&
    typeof linea.precio === 'number' &&
    typeof linea.disponible === 'number' &&
    typeof linea.cantidad === 'number' &&
    linea.cantidad >= 1
  );
}

export function interpretarCarrito(texto: string | null): LineaCarrito[] {
  if (!texto) {
    return [];
  }
  try {
    const guardado = JSON.parse(texto) as Partial<CarritoGuardado>;
    if (guardado.version !== VERSION_CARRITO || !Array.isArray(guardado.lineas)) {
      return [];
    }
    return guardado.lineas.filter(esLineaCarrito).map(function (linea) {
      return { ...linea, noDisponible: linea.noDisponible === true };
    });
  } catch {
    return [];
  }
}

export function serializarCarrito(lineas: LineaCarrito[]): string {
  const guardado: CarritoGuardado = { version: VERSION_CARRITO, lineas };
  return JSON.stringify(guardado);
}

export function leerCarrito(clave: string = CLAVE_CARRITO): LineaCarrito[] {
  try {
    return interpretarCarrito(localStorage.getItem(clave));
  } catch {
    return [];
  }
}

export function guardarCarrito(lineas: LineaCarrito[], clave: string = CLAVE_CARRITO): void {
  try {
    if (lineas.length === 0) {
      localStorage.removeItem(clave);
    } else {
      localStorage.setItem(clave, serializarCarrito(lineas));
    }
  } catch {
    return;
  }
}
