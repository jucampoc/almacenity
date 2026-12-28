import { useSyncExternalStore } from 'react';
import { obtenerModo, suscribirModo, type ModoTema } from './modoTema';

export function useModoTema(): ModoTema {
  return useSyncExternalStore(suscribirModo, obtenerModo);
}
