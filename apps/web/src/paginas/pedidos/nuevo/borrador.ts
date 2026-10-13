import type { ClienteResumen } from '@almacenity/tipos';
import { esLineaCarrito } from '../../../carrito/almacenamiento';
import type { LineaCarrito } from '../../../carrito/lineas';
import { borrarBorrador, guardarBorrador, leerBorrador } from '../../../utilidades/borrador';

export interface BorradorPedido {
  cliente: ClienteResumen | null;
  lineas: LineaCarrito[];
  nota: string;
}

export const BORRADOR_VACIO: BorradorPedido = { cliente: null, lineas: [], nota: '' };

export function claveBorradorPedido(usuarioId: number): string {
  return `almacenity.borrador.pedido.${usuarioId}`;
}

function esCliente(valor: unknown): valor is ClienteResumen {
  if (valor === null || typeof valor !== 'object') {
    return false;
  }
  const cliente = valor as Record<string, unknown>;
  return (
    typeof cliente.id === 'number' &&
    typeof cliente.nombre === 'string' &&
    typeof cliente.telefono === 'string' &&
    typeof cliente.direccion === 'string' &&
    typeof cliente.tieneCuenta === 'boolean'
  );
}

export function leerBorradorPedido(clave: string): BorradorPedido {
  const guardado = leerBorrador<Partial<BorradorPedido>>(clave);
  if (!guardado || typeof guardado !== 'object') {
    return BORRADOR_VACIO;
  }
  return {
    cliente: esCliente(guardado.cliente) ? guardado.cliente : null,
    lineas: Array.isArray(guardado.lineas)
      ? guardado.lineas.filter(esLineaCarrito).map(function (linea) {
          return { ...linea, noDisponible: linea.noDisponible === true };
        })
      : [],
    nota: typeof guardado.nota === 'string' ? guardado.nota : '',
  };
}

export function guardarBorradorPedido(clave: string, borrador: BorradorPedido): void {
  if (borrador.cliente === null && borrador.lineas.length === 0 && borrador.nota.trim() === '') {
    borrarBorrador(clave);
  } else {
    guardarBorrador(clave, borrador);
  }
}
