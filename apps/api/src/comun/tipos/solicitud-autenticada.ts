import type { Request } from 'express';
import type { CargaToken, ClaseUsuario, Permiso, RolAsignado } from '@almacenity/tipos';

export interface UsuarioAutenticado extends CargaToken {
  clase: ClaseUsuario;
  rolAsignado: RolAsignado | null;
  permisos: Permiso[];
}

export interface SolicitudAutenticada extends Request {
  usuario?: UsuarioAutenticado;
}
