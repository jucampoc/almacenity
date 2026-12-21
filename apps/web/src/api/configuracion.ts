import type { AccesoDelHost, ConfiguracionPublica } from '@almacenity/tipos';
import { solicitar } from './cliente';

export const clavesConfiguracion = {
  publica: ['configuracion', 'publica'] as const,
};

export function obtenerConfiguracionPublica(): Promise<ConfiguracionPublica> {
  return solicitar<ConfiguracionPublica>('/configuracion/publica');
}

export const clavesAcceso = {
  host: ['configuracion', 'acceso'] as const,
};

export function obtenerAccesoDelHost(): Promise<AccesoDelHost> {
  return solicitar<AccesoDelHost>('/configuracion/acceso');
}
