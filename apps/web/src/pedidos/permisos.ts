import type { PerfilUsuario, Permiso } from '@almacenity/tipos';
import { cumpleRequisito } from '../sesion/permisos';

export const PERMISOS_VER_PEDIDOS: Permiso[] = ['pedidos.ver_todos', 'pedidos.ver_propios'];

export function puedeVerPedidos(usuario: PerfilUsuario): boolean {
  return cumpleRequisito(usuario, { permisos: PERMISOS_VER_PEDIDOS });
}
