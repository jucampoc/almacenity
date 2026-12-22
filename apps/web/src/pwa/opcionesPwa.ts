import type { VitePWAOptions } from 'vite-plugin-pwa';

export const OPCIONES_PWA: Partial<VitePWAOptions> = {
  strategies: 'injectManifest',
  srcDir: 'src/pwa',
  filename: 'sw.ts',
  registerType: 'autoUpdate',
  injectRegister: false,
  includeManifestIcons: false,
  manifest: {
    name: 'Almacenity',
    short_name: 'Almacenity',
    description: 'Inventario, pedidos, facturación y finanzas de la bodega',
    lang: 'es',
    id: '/',
    start_url: '/inicio',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: '#ffffff',
    background_color: '#f8fafc',
    icons: [
      { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  injectManifest: {
    globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2}'],
  },
  devOptions: {
    enabled: true,
    type: 'module',
  },
};
