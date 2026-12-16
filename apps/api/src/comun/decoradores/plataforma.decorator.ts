import { applyDecorators, SetMetadata } from '@nestjs/common';
import { PREFIJO_API } from '../configurar-aplicacion';

export const CLAVE_RUTA_PLATAFORMA = 'rutaPlataforma';
export const CLAVE_SIN_SESION_PLATAFORMA = 'sinSesionPlataforma';
export const CLAVE_ANTES_DE_MFA = 'antesDeMfa';
export const CLAVE_PERMISO_PLATAFORMA = 'permisoPlataforma';
export const CLAVE_CUENTA_PROPIA_PLATAFORMA = 'cuentaPropiaPlataforma';
export const CLAVE_AUDITA_SIN_PERMISO = 'auditaSinPermiso';
export const PREFIJO_RUTAS_PLATAFORMA = 'plataforma';

export function ControladorPlataforma() {
  return applyDecorators(SetMetadata(CLAVE_RUTA_PLATAFORMA, true));
}

export function SinSesionPlataforma() {
  return SetMetadata(CLAVE_SIN_SESION_PLATAFORMA, true);
}

export function AntesDeMfa() {
  return SetMetadata(CLAVE_ANTES_DE_MFA, true);
}

export function PermisoPlataforma(codigo: string) {
  return SetMetadata(CLAVE_PERMISO_PLATAFORMA, codigo);
}

export function CuentaPropiaPlataforma() {
  return SetMetadata(CLAVE_CUENTA_PROPIA_PLATAFORMA, true);
}

export type AccionAuditada = 'reenvio_aviso' | 'cierre_aviso' | 'reanudacion_cola';

export function AuditaSinPermiso(accion: AccionAuditada) {
  return SetMetadata(CLAVE_AUDITA_SIN_PERMISO, accion);
}

const RUTA_PLATAFORMA = `/${PREFIJO_API}/${PREFIJO_RUTAS_PLATAFORMA}`;

export function esRutaDePlataforma(ruta: string | undefined): boolean {
  const normalizada = (ruta ?? '').toLowerCase().replace(/\/{2,}/g, '/');
  return normalizada === RUTA_PLATAFORMA || normalizada.startsWith(`${RUTA_PLATAFORMA}/`);
}
