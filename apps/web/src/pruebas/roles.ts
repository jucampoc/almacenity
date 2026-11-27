import {
  CATALOGO_PERMISOS,
  PERMISOS_POR_ROL,
  ROLES,
  type CatalogoPermisos,
  type Permiso,
  type RolEmpresa,
} from '@almacenity/tipos';

export const CATALOGO_PRUEBA: CatalogoPermisos = CATALOGO_PERMISOS.map(function (definicion) {
  return {
    codigo: definicion.codigo,
    nombre: definicion.nombre,
    grupo: definicion.grupo,
    ambito: definicion.ambito,
    exclusivoDe: 'exclusivoDe' in definicion ? definicion.exclusivoDe : null,
    rolesPorDefecto: ROLES.filter(function (rol) {
      return PERMISOS_POR_ROL[rol].includes(definicion.codigo);
    }),
  };
});

export function crearRolPrueba(cambios: Partial<RolEmpresa> = {}): RolEmpresa {
  return {
    id: 6,
    nombre: 'Bodega nocturna',
    clase: 'empleado',
    protegido: false,
    predeterminado: false,
    permisos: ['productos.ver', 'alertas.ver'],
    usuariosActivos: 0,
    usuariosInactivos: 0,
    version: '2026-11-20T10:00:00.000Z',
    ...cambios,
  };
}

function predeterminado(
  id: number,
  nombre: string,
  clase: RolEmpresa['clase'],
  permisos: readonly Permiso[],
): RolEmpresa {
  return crearRolPrueba({
    id,
    nombre,
    clase,
    protegido: clase !== 'empleado',
    predeterminado: true,
    permisos: [...permisos],
    usuariosActivos: 1,
  });
}

export const ROLES_PRUEBA: RolEmpresa[] = [
  predeterminado(1, 'Dueño', 'dueno', PERMISOS_POR_ROL.dueno),
  predeterminado(2, 'Encargada', 'empleado', PERMISOS_POR_ROL.encargada),
  predeterminado(3, 'Empacador', 'empleado', PERMISOS_POR_ROL.empacador),
  predeterminado(4, 'Distribuidor', 'empleado', PERMISOS_POR_ROL.distribuidor),
  predeterminado(5, 'Cliente', 'cliente', PERMISOS_POR_ROL.cliente),
  crearRolPrueba(),
];
