import { esCodigoMayorista, RUTA_MAYORISTA } from '@almacenity/tipos';

const CLAVE_ENLACE = 'almacenity.mayorista';

export function rutaMayorista(codigo: string): string {
  return `${RUTA_MAYORISTA}/${codigo}`;
}

export function recordarEnlaceMayorista(codigo: string): void {
  try {
    sessionStorage.setItem(CLAVE_ENLACE, codigo);
  } catch {
    return;
  }
}

export function leerEnlaceMayorista(): string | null {
  try {
    const codigo = sessionStorage.getItem(CLAVE_ENLACE);
    return codigo && esCodigoMayorista(codigo) ? codigo : null;
  } catch {
    return null;
  }
}
