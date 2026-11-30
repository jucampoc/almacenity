import type { ProxyOptions } from 'vite';

export const DESTINO_API = 'http://localhost:3000';

export function crearProxyApi(destino: string = DESTINO_API): Record<string, ProxyOptions> {
  return {
    '/api': { target: destino, changeOrigin: false, xfwd: false },
  };
}
