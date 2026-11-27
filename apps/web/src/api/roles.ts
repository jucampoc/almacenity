import type {
  CatalogoPermisos,
  RolEmpresa,
  SolicitudActualizarRol,
  SolicitudCrearRol,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_ROLES = '/seguridad/roles';

export const clavesRoles = {
  todas: ['roles'] as const,
  lista: ['roles', 'lista'] as const,
  detalle: function (id: number) {
    return ['roles', 'detalle', id] as const;
  },
  catalogo: ['roles', 'catalogo'] as const,
};

export function listarRoles(): Promise<RolEmpresa[]> {
  return solicitar<RolEmpresa[]>(RUTA_ROLES);
}

export function obtenerRol(id: number): Promise<RolEmpresa> {
  return solicitar<RolEmpresa>(`${RUTA_ROLES}/${id}`);
}

export function crearRol(solicitud: SolicitudCrearRol): Promise<RolEmpresa> {
  return solicitar<RolEmpresa>(RUTA_ROLES, { metodo: 'POST', cuerpo: solicitud });
}

export function actualizarRol(id: number, solicitud: SolicitudActualizarRol): Promise<RolEmpresa> {
  return solicitar<RolEmpresa>(`${RUTA_ROLES}/${id}`, { metodo: 'PATCH', cuerpo: solicitud });
}

export function eliminarRol(id: number): Promise<void> {
  return solicitar<void>(`${RUTA_ROLES}/${id}`, { metodo: 'DELETE' });
}

export function obtenerCatalogoPermisos(): Promise<CatalogoPermisos> {
  return solicitar<CatalogoPermisos>('/seguridad/permisos/catalogo');
}
