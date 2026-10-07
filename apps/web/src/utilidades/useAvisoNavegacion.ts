import type { EstadoConAviso } from './navegacion';
import { useEstadoNavegacion } from './useEstadoNavegacion';

function leerAviso(estado: unknown): string | null {
  return (estado as EstadoConAviso | null)?.aviso ?? null;
}

export function useAvisoNavegacion(): string | null {
  return useEstadoNavegacion(leerAviso);
}
