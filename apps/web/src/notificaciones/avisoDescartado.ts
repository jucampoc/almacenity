const PREFIJO = 'almacenity.push.aviso.';

export function leerAvisoDescartado(usuarioId: number): string | null {
  try {
    return localStorage.getItem(`${PREFIJO}${usuarioId}`);
  } catch {
    return null;
  }
}

export function guardarAvisoDescartado(usuarioId: number, estado: string): void {
  try {
    localStorage.setItem(`${PREFIJO}${usuarioId}`, estado);
  } catch {
    return;
  }
}
