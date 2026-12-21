const CLAVE_EMPRESA_PESTANA = 'almacenity.empresa';

export const RUTA_INICIAR_SESION = '/iniciar-sesion';
export const RUTA_SEGURIDAD_CUENTA = '/seguridad-de-la-cuenta';

export function leerEmpresaPestana(): string | null {
  return sessionStorage.getItem(CLAVE_EMPRESA_PESTANA);
}

export function guardarEmpresaPestana(codigo: string): void {
  sessionStorage.setItem(CLAVE_EMPRESA_PESTANA, codigo);
}

export function borrarEmpresaPestana(): void {
  sessionStorage.removeItem(CLAVE_EMPRESA_PESTANA);
}

export function haySesionGuardada(): boolean {
  return leerEmpresaPestana() !== null;
}
