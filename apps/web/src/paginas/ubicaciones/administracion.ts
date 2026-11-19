import type { QueryClient } from '@tanstack/react-query';
import { ErrorApi } from '../../api/cliente';
import { clavesInventario } from '../../api/inventario';

const ESTADO_CONFLICTO = 409;
export const MAXIMO_NOMBRE_UBICACION = 40;

export function mensajeConflicto(error: unknown): string | null {
  return error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO
    ? error.mensajes.join('. ')
    : null;
}

export function invalidarUbicaciones(clienteConsultas: QueryClient): Promise<unknown> {
  return Promise.all([
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.cuartos }),
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.ubicaciones }),
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos }),
  ]);
}

export function textoCajas(cantidad: number): string {
  return cantidad === 1 ? '1 caja' : `${cantidad} cajas`;
}
