import type { Request } from 'express';
import type { ClaseUsuario, IdentidadAutenticada, Permiso, RolAsignado } from '@almacenity/tipos';

export interface UsuarioAutenticado extends IdentidadAutenticada {
  clase: ClaseUsuario;
  rolAsignado: RolAsignado | null;
  permisos: Permiso[];
  empresaSuspendida?: boolean;
  versionCredencial?: number;
}

export interface SesionDeCuenta {
  id: number;
  empresaId: number;
  usuarioId: number;
  codigoEmpresa: string;
  seguro: boolean;
  venceEn: Date;
}

export interface SolicitudAutenticada extends Request {
  usuario?: UsuarioAutenticado;
  sesionCuenta?: SesionDeCuenta;
}
