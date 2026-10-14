import type { LineaPedidoCliente, VarianteCarrito } from '@almacenity/tipos';
import { agregarLinea, type DatosLineaCarrito, type LineaCarrito } from '../carrito/lineas';
import type { Conflicto } from './conflictos';

export const ESPERA_BUSQUEDA_MS = 300;

export type ResultadoAgregarLinea = 'agregada' | 'repetida' | 'maximo';

export interface LineaEditable extends LineaCarrito {
  precioCopiado?: boolean;
}

export function idLineaPedido(varianteId: number): string {
  return `linea-pedido-${varianteId}`;
}

export function enfocarLinea(varianteId: number): void {
  const elemento = document.getElementById(idLineaPedido(varianteId));
  const campo = elemento?.querySelector('input');
  if (campo) {
    campo.focus();
  }
}

export function agregarSinRepetir(
  lineas: LineaEditable[],
  datos: DatosLineaCarrito,
): { lineas: LineaEditable[]; resultado: ResultadoAgregarLinea } {
  const existente = lineas.some(function (linea) {
    return linea.varianteId === datos.varianteId;
  });
  if (existente) {
    return { lineas, resultado: 'repetida' };
  }
  const agregado = agregarLinea(lineas, datos, 1);
  if (agregado.maximoLineas) {
    return { lineas, resultado: 'maximo' };
  }
  return { lineas: agregado.lineas, resultado: 'agregada' };
}

export function lineasDesdePedido(
  lineas: LineaPedidoCliente[],
  variantes: VarianteCarrito[],
): LineaEditable[] {
  const porId = new Map(
    variantes.map(function (variante) {
      return [variante.varianteId, variante] as const;
    }),
  );
  return lineas.map(function (linea) {
    const actual = porId.get(linea.varianteId);
    return {
      varianteId: linea.varianteId,
      productoId: actual ? actual.productoId : 0,
      codigo: linea.codigo,
      nombre: linea.nombre,
      variante: linea.variante,
      codigoVariante: actual ? actual.codigoVariante : null,
      precio: linea.precioUnitario,
      disponible: linea.cantidad + (actual ? Math.max(0, actual.disponible) : 0),
      fotoMiniatura: actual ? actual.fotoMiniatura : null,
      cantidad: linea.cantidad,
      noDisponible: false,
      precioCopiado: true,
    };
  });
}

export function aplicarConflicto<L extends LineaCarrito>(
  lineas: L[],
  conflicto: Conflicto,
  previas: Map<number, number> = new Map(),
): L[] {
  return lineas.map(function (linea) {
    if (conflicto.tipo === 'stock') {
      const afectada = conflicto.lineas.find(function (fila) {
        return fila.varianteId === linea.varianteId;
      });
      if (!afectada) {
        return linea;
      }
      const maximo =
        (previas.get(linea.varianteId) ?? 0) +
        (afectada.motivo === 'no_disponible' ? 0 : Math.max(0, afectada.disponible));
      if (maximo <= 0) {
        return { ...linea, disponible: 0, noDisponible: true };
      }
      return { ...linea, disponible: maximo, cantidad: Math.min(linea.cantidad, maximo) };
    }
    const afectada = conflicto.lineas.find(function (fila) {
      return fila.varianteId === linea.varianteId;
    });
    if (!afectada) {
      return linea;
    }
    if (afectada.precioActual === null) {
      return { ...linea, noDisponible: true };
    }
    return { ...linea, precio: afectada.precioActual };
  });
}
