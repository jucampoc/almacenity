import type {
  AccionPermisoUsuario,
  EstadoPermisoUsuario,
  TipoPermisoUsuario,
} from '@almacenity/tipos';

export const ACCION_POR_ESTADO: Record<EstadoPermisoUsuario, AccionPermisoUsuario> = {
  concedido: 'conceder',
  quitado: 'quitar',
  por_defecto: 'restablecer',
};

export function calcularAjusteNormalizado(
  estado: EstadoPermisoUsuario,
  vienePorDefecto: boolean,
): TipoPermisoUsuario | null {
  if (estado === 'concedido' && !vienePorDefecto) {
    return 'concedido';
  }
  if (estado === 'quitado' && vienePorDefecto) {
    return 'quitado';
  }
  return null;
}
