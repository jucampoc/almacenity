import type { Request } from 'express';
import type { CargaToken, Permiso } from '@almacenity/tipos';

export interface UsuarioAutenticado extends CargaToken {
  permisos: Permiso[];
}

export interface SolicitudAutenticada extends Request {
  usuario?: UsuarioAutenticado;
}
