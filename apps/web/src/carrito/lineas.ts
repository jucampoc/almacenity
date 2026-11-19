import type { VarianteCarrito } from '@almacenity/tipos';
import { formatearPesos } from '../utilidades/formato';

export const MAXIMO_LINEAS_CARRITO = 50;

export interface DatosLineaCarrito {
  varianteId: number;
  productoId: number;
  codigo: string;
  nombre: string;
  variante: string | null;
  codigoVariante: string | null;
  precio: number;
  disponible: number;
  fotoMiniatura: string | null;
}

export interface LineaCarrito extends DatosLineaCarrito {
  cantidad: number;
  noDisponible: boolean;
}

export interface ResultadoAgregar {
  lineas: LineaCarrito[];
  agregado: boolean;
  limitada: boolean;
  cantidadEnCarrito: number;
  maximoLineas: boolean;
}

export type CambioCarrito =
  | { tipo: 'precio'; nombre: string; anterior: number; nuevo: number }
  | { tipo: 'cantidad'; nombre: string; cantidad: number }
  | { tipo: 'noDisponible'; nombre: string };

export interface TotalesCarrito {
  unidades: number;
  total: number;
}

export function nombreLineaCarrito(linea: { nombre: string; variante: string | null }): string {
  return linea.variante ? `${linea.nombre} (${linea.variante})` : linea.nombre;
}

export function aCentavos(valor: number): number {
  return Math.round(valor * 100);
}

export function subtotalCentavos(linea: LineaCarrito): number {
  return aCentavos(linea.precio) * linea.cantidad;
}

export function calcularTotales(lineas: LineaCarrito[]): TotalesCarrito {
  let unidades = 0;
  let centavos = 0;
  for (const linea of lineas) {
    if (!linea.noDisponible) {
      unidades += linea.cantidad;
      centavos += subtotalCentavos(linea);
    }
  }
  return { unidades, total: centavos / 100 };
}

function limitar(cantidad: number, disponible: number): number {
  return Math.max(1, Math.min(Math.floor(cantidad), disponible));
}

export function agregarLinea(
  lineas: LineaCarrito[],
  datos: DatosLineaCarrito,
  cantidad: number,
): ResultadoAgregar {
  const existente = lineas.find(function (linea) {
    return linea.varianteId === datos.varianteId;
  });
  if (datos.disponible <= 0) {
    return {
      lineas,
      agregado: false,
      limitada: true,
      cantidadEnCarrito: existente ? existente.cantidad : 0,
      maximoLineas: false,
    };
  }
  if (!existente && lineas.length >= MAXIMO_LINEAS_CARRITO) {
    return { lineas, agregado: false, limitada: false, cantidadEnCarrito: 0, maximoLineas: true };
  }
  const deseada = (existente && !existente.noDisponible ? existente.cantidad : 0) + cantidad;
  const final = limitar(deseada, datos.disponible);
  const nueva: LineaCarrito = { ...datos, cantidad: final, noDisponible: false };
  return {
    lineas: existente
      ? lineas.map(function (linea) {
          return linea.varianteId === datos.varianteId ? nueva : linea;
        })
      : [...lineas, nueva],
    agregado: true,
    limitada: deseada > final,
    cantidadEnCarrito: final,
    maximoLineas: false,
  };
}

export function cambiarCantidadLinea(
  lineas: LineaCarrito[],
  varianteId: number,
  cantidad: number,
): LineaCarrito[] {
  return lineas.map(function (linea) {
    return linea.varianteId === varianteId && !linea.noDisponible
      ? { ...linea, cantidad: limitar(cantidad, linea.disponible) }
      : linea;
  });
}

export function quitarLinea(lineas: LineaCarrito[], varianteId: number): LineaCarrito[] {
  return lineas.filter(function (linea) {
    return linea.varianteId !== varianteId;
  });
}

function datosDeVariante(variante: VarianteCarrito): DatosLineaCarrito {
  return {
    varianteId: variante.varianteId,
    productoId: variante.productoId,
    codigo: variante.codigo,
    nombre: variante.nombre,
    variante: variante.variante,
    codigoVariante: variante.codigoVariante,
    precio: variante.precio,
    disponible: variante.disponible,
    fotoMiniatura: variante.fotoMiniatura,
  };
}

export function aplicarRevalidacion(
  lineas: LineaCarrito[],
  variantes: VarianteCarrito[],
): { lineas: LineaCarrito[]; cambios: CambioCarrito[] } {
  const porId = new Map(
    variantes.map(function (variante) {
      return [variante.varianteId, variante] as const;
    }),
  );
  const cambios: CambioCarrito[] = [];
  const nuevas = lineas.map(function (linea): LineaCarrito {
    const actual = porId.get(linea.varianteId);
    const nombre = nombreLineaCarrito(linea);
    if (!actual || actual.disponible <= 0) {
      if (!linea.noDisponible) {
        cambios.push({ tipo: 'noDisponible', nombre });
      }
      return { ...linea, ...(actual ? datosDeVariante(actual) : {}), noDisponible: true };
    }
    if (!linea.noDisponible && aCentavos(actual.precio) !== aCentavos(linea.precio)) {
      cambios.push({ tipo: 'precio', nombre, anterior: linea.precio, nuevo: actual.precio });
    }
    const cantidad = Math.min(linea.cantidad, actual.disponible);
    if (!linea.noDisponible && cantidad < linea.cantidad) {
      cambios.push({ tipo: 'cantidad', nombre, cantidad });
    }
    return { ...datosDeVariante(actual), cantidad: Math.max(1, cantidad), noDisponible: false };
  });
  return { lineas: nuevas, cambios };
}

export function describirCambio(cambio: CambioCarrito): string {
  if (cambio.tipo === 'precio') {
    return `el precio de ${cambio.nombre} cambió de ${formatearPesos(cambio.anterior)} a ${formatearPesos(cambio.nuevo)}`;
  }
  if (cambio.tipo === 'cantidad') {
    return `la cantidad de ${cambio.nombre} se limitó a ${cambio.cantidad}`;
  }
  return `${cambio.nombre} ya no está disponible`;
}
