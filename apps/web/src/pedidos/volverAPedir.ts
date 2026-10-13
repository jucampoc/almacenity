import type { LineaPedidoCliente } from '@almacenity/tipos';
import type { CambioCarrito, DatosLineaCarrito } from '../carrito/lineas';

export interface ResumenVolverAPedir {
  numero: number;
  agregados: number;
  sinEspacio: number;
  cambios: CambioCarrito[];
}

export interface EstadoVolverAPedir {
  volverAPedir: ResumenVolverAPedir;
}

export function datosDesdeLineaPedido(
  linea: LineaPedidoCliente,
  disponible: number,
): DatosLineaCarrito {
  return {
    varianteId: linea.varianteId,
    productoId: 0,
    codigo: linea.codigo,
    nombre: linea.nombre,
    variante: linea.variante,
    codigoVariante: null,
    precio: linea.precioUnitario,
    disponible,
    fotoMiniatura: null,
  };
}

export function leerVolverAPedir(estado: unknown): ResumenVolverAPedir | null {
  if (estado === null || typeof estado !== 'object') {
    return null;
  }
  const resumen = (estado as Record<string, unknown>).volverAPedir;
  if (resumen === null || typeof resumen !== 'object') {
    return null;
  }
  const valores = resumen as Record<string, unknown>;
  if (
    typeof valores.numero !== 'number' ||
    typeof valores.agregados !== 'number' ||
    typeof valores.sinEspacio !== 'number' ||
    !Array.isArray(valores.cambios)
  ) {
    return null;
  }
  return resumen as ResumenVolverAPedir;
}
