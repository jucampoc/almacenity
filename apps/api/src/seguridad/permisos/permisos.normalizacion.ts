import {
  esPermiso,
  PERMISOS_POR_ROL,
  permisoConcedibleA,
  type AccionPermisoUsuario,
  type AjustePermisoUsuario,
  type EstadoPermisoUsuario,
  type Rol,
  type TipoPermisoUsuario,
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

export function ajusteSigueVigente(ajuste: AjustePermisoUsuario, rol: Rol): boolean {
  if (rol === 'desarrollador' || !esPermiso(ajuste.permiso)) {
    return false;
  }
  if (!permisoConcedibleA(ajuste.permiso, rol)) {
    return false;
  }
  return (
    calcularAjusteNormalizado(ajuste.tipo, PERMISOS_POR_ROL[rol].includes(ajuste.permiso)) ===
    ajuste.tipo
  );
}
