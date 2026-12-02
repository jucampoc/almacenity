import type { PerfilUsuario, Permiso } from '@almacenity/tipos';

export const PERMISOS_DE_LECTURA: readonly Permiso[] = [
  'productos.ver',
  'costos.ver',
  'movimientos.historial',
  'alertas.ver',
  'mis_pedidos.ver',
  'pedidos.ver_propios',
  'pedidos.ver_todos',
  'facturas.ver',
  'cobros.ver_todos',
  'reportes.ver',
  'auditoria.ver',
];

export function enSoloLectura(perfil: PerfilUsuario): PerfilUsuario {
  if (!perfil.empresaSuspendida) {
    return perfil;
  }
  return {
    ...perfil,
    permisos: perfil.permisos.filter(function (permiso) {
      return (PERMISOS_DE_LECTURA as readonly string[]).includes(permiso);
    }),
  };
}
