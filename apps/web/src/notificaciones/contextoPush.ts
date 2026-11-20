import { createContext, useContext } from 'react';
import type { EstadoPush } from './push';

export interface ValorPush {
  estado: EstadoPush | 'evaluando' | null;
  usuarioId: number | null;
  procesando: boolean;
  activar: () => void;
}

export const ContextoPush = createContext<ValorPush | null>(null);

export function usePushGlobal(): ValorPush | null {
  return useContext(ContextoPush);
}
