import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { OPCIONES_PWA } from './src/pwa/opcionesPwa.ts';
import { pluginHostRetirado } from './src/servidor/hostRetirado.ts';
import { CABECERAS_WEB, pluginPoliticaScripts } from './src/servidor/privacidad.ts';
import { crearProxyApi } from './src/servidor/proxyApi.ts';
import { pluginTextosDesarrollo } from './src/servidor/textosDesarrollo.ts';

const PROXY_API = crearProxyApi();

export default defineConfig({
  plugins: [
    pluginHostRetirado(),
    react(),
    tailwindcss(),
    VitePWA(OPCIONES_PWA),
    pluginPoliticaScripts(),
    pluginTextosDesarrollo(),
  ],
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    headers: CABECERAS_WEB,
    proxy: PROXY_API,
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: true,
    headers: CABECERAS_WEB,
    proxy: PROXY_API,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['../api/test/sin-red-externa.ts', './src/pruebas/configuracion.ts'],
  },
});
