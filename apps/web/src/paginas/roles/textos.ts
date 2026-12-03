export { ETIQUETAS_CLASE } from '../../sesion/etiquetasRol';

export const AYUDA_OBLIGATORIOS_DUENO =
  'El rol Administrador de la empresa siempre conserva Gestionar usuarios y Administrar roles: no se pueden quitar.';
export const AYUDA_PERMISOS_CLIENTE =
  'El rol Cliente tiene exactamente estos permisos y no se pueden cambiar. Solo puedes cambiar su nombre.';
export const AYUDA_RESERVADOS_EMPLEADO =
  'Gestionar usuarios y Administrar roles son exclusivos del rol Administrador de la empresa, y Mis pedidos del rol Cliente. Por eso no aparecen aquí.';
export const AYUDA_ROL_PROTEGIDO =
  'El rol Administrador de la empresa y el rol Cliente no se pueden eliminar.';

export function textoUsuarios(activos: number, inactivos: number): string {
  const total = activos + inactivos;
  if (total === 0) {
    return 'Sin usuarios asignados';
  }
  const conActivos = activos === 1 ? '1 usuario activo' : `${activos} usuarios activos`;
  if (inactivos === 0) {
    return conActivos;
  }
  const conInactivos = inactivos === 1 ? '1 inactivo' : `${inactivos} inactivos`;
  return `${conActivos} · ${conInactivos}`;
}

export function ayudaEliminacion(activos: number, inactivos: number): string {
  const total = activos + inactivos;
  const usuarios = total === 1 ? '1 usuario asignado' : `${total} usuarios asignados`;
  return `Este rol tiene ${usuarios}${inactivos > 0 ? ', contando los inactivos' : ''}. Asígnales otro rol antes de eliminarlo.`;
}
