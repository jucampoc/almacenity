import type { QueryClient } from '@tanstack/react-query';
import { clavesCatalogo } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { clavesInventario } from '../../api/inventario';

const ESTADO_CONFLICTO = 409;
export const MAXIMO_NOMBRE_CATEGORIA = 60;

export function textoProductos(cantidad: number): string {
  return cantidad === 1 ? '1 producto' : `${cantidad} productos`;
}

export function textoMovidos(cantidad: number, destino: string): string {
  return cantidad === 1
    ? `1 producto movido a ${destino}`
    : `${cantidad} productos movidos a ${destino}`;
}

export function rutaProductosDeCategoria(id: number): string {
  return `/productos?categoria=${id}&estado=todos`;
}

export function mensajeConflicto(error: unknown): string | null {
  return error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO
    ? error.mensajes.join('. ')
    : null;
}

export function invalidarCategorias(clienteConsultas: QueryClient): Promise<unknown> {
  return Promise.all([
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.categorias }),
    clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos }),
    clienteConsultas.invalidateQueries({ queryKey: clavesCatalogo.todas }),
  ]);
}
