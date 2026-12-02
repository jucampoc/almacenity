import { applyDecorators, SetMetadata } from '@nestjs/common';
import { PREFIJO_API } from '../configurar-aplicacion';

export const CLAVE_RUTA_PLATAFORMA = 'rutaPlataforma';
export const CLAVE_SIN_SESION_PLATAFORMA = 'sinSesionPlataforma';
export const CLAVE_ANTES_DE_MFA = 'antesDeMfa';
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

const RUTA_PLATAFORMA = `/${PREFIJO_API}/${PREFIJO_RUTAS_PLATAFORMA}`;

export function esRutaDePlataforma(ruta: string | undefined): boolean {
  const normalizada = (ruta ?? '').toLowerCase().replace(/\/{2,}/g, '/');
  return normalizada === RUTA_PLATAFORMA || normalizada.startsWith(`${RUTA_PLATAFORMA}/`);
}
