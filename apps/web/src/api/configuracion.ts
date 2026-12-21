import type { ConfiguracionPublica } from '@almacenity/tipos';
import { solicitar } from './cliente';

export const clavesConfiguracion = {
  publica: ['configuracion', 'publica'] as const,
};

export function obtenerConfiguracionPublica(): Promise<ConfiguracionPublica> {
  return solicitar<ConfiguracionPublica>('/configuracion/publica');
}

