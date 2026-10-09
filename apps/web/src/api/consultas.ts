import { QueryClient } from '@tanstack/react-query';
import { ErrorApi } from './cliente';

const ESTADOS_SIN_REINTENTO = [400, 401, 403, 404, 429];
const REINTENTOS_MAXIMOS = 1;

export function debeReintentar(intentosFallidos: number, error: Error): boolean {
  if (error instanceof ErrorApi && ESTADOS_SIN_REINTENTO.includes(error.estado)) {
    return false;
  }
  return intentosFallidos < REINTENTOS_MAXIMOS;
}

export function crearClienteConsultas(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: debeReintentar,
        refetchOnWindowFocus: true,
      },
    },
  });
}

export const clienteConsultas = crearClienteConsultas();
