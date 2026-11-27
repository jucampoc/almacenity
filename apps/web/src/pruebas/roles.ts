import {
  CATALOGO_PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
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
  predeterminado(1, 'Dueño', 'dueno', PERMISOS_ROL_PREDETERMINADO.dueno),
  predeterminado(2, 'Encargada', 'empleado', PERMISOS_ROL_PREDETERMINADO.encargada),
  predeterminado(3, 'Empacador', 'empleado', PERMISOS_ROL_PREDETERMINADO.empacador),
  predeterminado(4, 'Distribuidor', 'empleado', PERMISOS_ROL_PREDETERMINADO.distribuidor),
  predeterminado(5, 'Cliente', 'cliente', PERMISOS_ROL_PREDETERMINADO.cliente),
  crearRolPrueba(),
];
