const CLAVE_TOKEN = 'almacenity.token';
const CLAVE_EMPRESA_PESTANA = 'almacenity.empresa';
const CLAVE_MODO_PESTANA = 'almacenity.entrada';
const MODO_CENTRAL = 'central';

export const RUTA_ENTRADA_CENTRAL = '/entrar';
export const RUTA_INICIO_SESION_HEREDADO = '/iniciar-sesion';
export const RUTA_VERIFICACION_MFA = '/verificacion-en-dos-pasos';
export const RUTA_SEGURIDAD_CUENTA = '/seguridad-de-la-cuenta';

export function leerEmpresaPestana(): string | null {
  return sessionStorage.getItem(CLAVE_EMPRESA_PESTANA);
}

export function guardarEmpresaPestana(codigo: string): void {
  sessionStorage.setItem(CLAVE_EMPRESA_PESTANA, codigo);
  sessionStorage.setItem(CLAVE_MODO_PESTANA, MODO_CENTRAL);
}

export function borrarEmpresaPestana(): void {
  sessionStorage.removeItem(CLAVE_EMPRESA_PESTANA);
}

export function olvidarModoCentral(): void {
  sessionStorage.removeItem(CLAVE_EMPRESA_PESTANA);
  sessionStorage.removeItem(CLAVE_MODO_PESTANA);
}

export function rutaDeEntrada(): string {
  return leerEmpresaPestana() !== null ||
    sessionStorage.getItem(CLAVE_MODO_PESTANA) === MODO_CENTRAL
    ? RUTA_ENTRADA_CENTRAL
    : RUTA_INICIO_SESION_HEREDADO;
}

export function leerToken(): string | null {
  if (leerEmpresaPestana() !== null) {
    return null;
  }
  return localStorage.getItem(CLAVE_TOKEN);
}

export function guardarToken(token: string): void {
  localStorage.setItem(CLAVE_TOKEN, token);
}

export function borrarToken(): void {
  localStorage.removeItem(CLAVE_TOKEN);
}

export function haySesionGuardada(): boolean {
  return leerEmpresaPestana() !== null || leerToken() !== null;
}
