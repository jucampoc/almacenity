import {
  esPermiso,
  PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
  type Permiso,
  type RolPredeterminado,
} from '@almacenity/tipos';

export type RolAnterior = RolPredeterminado | 'desarrollador';

export type TipoAjusteAnterior = 'concedido' | 'quitado';

export interface AjusteAnterior {
  permiso: string;
  tipo: TipoAjusteAnterior;
}

export const EXCLUSIVOS_ANTERIORES: Readonly<Record<string, RolAnterior>> = {
  'roles.administrar': 'dueno',
  'permisos.administrar': 'desarrollador',
  'mis_pedidos.crear': 'cliente',
  'mis_pedidos.ver': 'cliente',
  'mis_pedidos.gestionar': 'cliente',
};

function concedibleAntes(codigo: string, rol: RolAnterior): boolean {
  const exclusivo = EXCLUSIVOS_ANTERIORES[codigo];
  return exclusivo === undefined || exclusivo === rol;
}

export function permisosEfectivosAnteriores(
  rol: RolAnterior,
  ajustes: readonly AjusteAnterior[],
): Permiso[] {
  if (rol === 'desarrollador') {
    return [...PERMISOS];
  }
  const efectivos = new Set<Permiso>(PERMISOS_ROL_PREDETERMINADO[rol]);
  for (const ajuste of ajustes) {
    if (!esPermiso(ajuste.permiso)) {
      continue;
    }
    if (ajuste.tipo === 'quitado') {
      efectivos.delete(ajuste.permiso);
    } else if (concedibleAntes(ajuste.permiso, rol)) {
      efectivos.add(ajuste.permiso);
    }
  }
  return PERMISOS.filter(function (permiso) {
    return efectivos.has(permiso);
  });
}
