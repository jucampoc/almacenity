import type { Plugin } from 'vite';

export const CABECERAS_WEB = { 'Referrer-Policy': 'no-referrer' };

export const POLITICA_SCRIPTS = "script-src 'self'; object-src 'none'; base-uri 'none'";

export function pluginPoliticaScripts(): Plugin {
  return {
    name: 'almacenity-politica-scripts',
    apply: 'build',
    transformIndexHtml: function () {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: POLITICA_SCRIPTS },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}
