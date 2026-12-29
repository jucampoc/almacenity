import { PARAMETRO_EMPRESA_ENLACE, type ClaseUsuario } from '@almacenity/tipos';

const CLAVE_EMPRESA_PESTANA = 'almacenity.empresa';
const CLAVE_TIENDA_CLIENTE = 'almacenity.tienda';

export const RUTA_INICIAR_SESION = '/iniciar-sesion';

export function leerEmpresaPestana(): string | null {
  return sessionStorage.getItem(CLAVE_EMPRESA_PESTANA);
}

export function guardarEmpresaPestana(codigo: string): void {
  sessionStorage.setItem(CLAVE_EMPRESA_PESTANA, codigo);
}

export function borrarEmpresaPestana(): void {
  sessionStorage.removeItem(CLAVE_EMPRESA_PESTANA);
}

export function leerTiendaCliente(): string {
  return localStorage.getItem(CLAVE_TIENDA_CLIENTE) ?? '';
}

export function recordarTiendaDeCliente(clase: ClaseUsuario): void {
  const codigo = leerEmpresaPestana();
  if (clase === 'cliente' && codigo !== null) {
    localStorage.setItem(CLAVE_TIENDA_CLIENTE, codigo);
  }
}

export function olvidarTiendaCliente(): void {
  localStorage.removeItem(CLAVE_TIENDA_CLIENTE);
}

export function rutaIniciarSesion(codigoEmpresa: string): string {
  return codigoEmpresa === ''
    ? RUTA_INICIAR_SESION
    : `${RUTA_INICIAR_SESION}?${PARAMETRO_EMPRESA_ENLACE}=${encodeURIComponent(codigoEmpresa)}`;
}

export function haySesionGuardada(): boolean {
  return leerEmpresaPestana() !== null;
}
