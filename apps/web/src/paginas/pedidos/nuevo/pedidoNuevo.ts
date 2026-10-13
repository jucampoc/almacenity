import type { LineaCarrito } from '../../../carrito/lineas';
import type { Conflicto } from '../../../pedidos/conflictos';

export const RUTA_PEDIDOS = '/pedidos';
export const ESPERA_BUSQUEDA_MS = 300;

export type ResultadoAgregarLinea = 'agregada' | 'repetida' | 'maximo';

export function idLineaPedido(varianteId: number): string {
  return `linea-pedido-${varianteId}`;
}

export function aplicarConflicto(lineas: LineaCarrito[], conflicto: Conflicto): LineaCarrito[] {
  return lineas.map(function (linea) {
    if (conflicto.tipo === 'stock') {
      const afectada = conflicto.lineas.find(function (fila) {
        return fila.varianteId === linea.varianteId;
      });
      if (!afectada) {
        return linea;
      }
      if (afectada.motivo === 'no_disponible' || afectada.disponible <= 0) {
        return { ...linea, disponible: 0, noDisponible: true };
      }
      return {
        ...linea,
        disponible: afectada.disponible,
        cantidad: Math.min(linea.cantidad, afectada.disponible),
      };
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
