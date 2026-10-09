export interface LineaBase {
  varianteId: number;
  producto: { id: number; codigo: string; nombre: string };
  variante: string | null;
}

export const MENSAJE_CANTIDAD_INVALIDA = 'Escribe un número entero mayor o igual a 1';

export function nombreLinea(linea: LineaBase): string {
  return linea.variante ? `${linea.producto.nombre} (${linea.variante})` : linea.producto.nombre;
}

export function interpretarEntero(texto: string, minimo: number): number | null {
  const limpio = texto.trim();
  return /^\d+$/.test(limpio) && Number(limpio) >= minimo ? Number(limpio) : null;
}

export function formatearDiferencia(cantidad: number): string {
  return cantidad > 0 ? `+${cantidad}` : `−${Math.abs(cantidad)}`;
}

export const MENSAJE_MOTIVO_INVALIDO = 'Escribe un motivo de al menos 3 caracteres';

export function motivoValido(motivo: string): boolean {
  return motivo.trim().length >= 3;
}
