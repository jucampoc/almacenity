import { OPCIONES_PWA } from './opcionesPwa';

describe('opciones de la PWA', function () {
  it('habilita el worker en el servidor de desarrollo como módulo', function () {
    expect(OPCIONES_PWA.devOptions).toEqual({ enabled: true, type: 'module' });
  });

  it('en desarrollo no precachea index.html como respaldo de navegación', function () {
    expect(OPCIONES_PWA.devOptions).not.toHaveProperty('navigateFallback');
  });

  it('compila el worker propio con injectManifest y se actualiza solo', function () {
    expect(OPCIONES_PWA).toMatchObject({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
    });
  });

  it('no configura caché en tiempo de ejecución para ninguna ruta', function () {
    expect(OPCIONES_PWA).not.toHaveProperty('workbox');
    expect(OPCIONES_PWA.injectManifest).toEqual({
      globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2}'],
    });
  });
});
