// @vitest-environment node
import { readFileSync } from 'node:fs';
import { get } from 'node:http';
import { createServer } from 'vite';
import {
  paginaDeDesarrollo,
  pluginTextosDesarrollo,
  RUTA_TEXTOS_DESARROLLO,
} from './textosDesarrollo';

function pedir(url: URL): Promise<{ tipo: string | undefined; cuerpo: string }> {
  return new Promise(function (resolver, rechazar) {
    get(url, function (respuesta) {
      let cuerpo = '';
      respuesta.setEncoding('utf8');
      respuesta.on('data', function (parte: string) {
        cuerpo += parte;
      });
      respuesta.on('end', function () {
        resolver({ tipo: respuesta.headers['content-type'], cuerpo });
      });
    }).on('error', rechazar);
  });
}

describe('textos de desarrollo', function () {
  it('el servidor de desarrollo sirve las URL de .env.demo.example, marcadas como no legales', async function () {
    const ejemplo = readFileSync('../api/.env.demo.example', 'utf8');
    const rutas = [...ejemplo.matchAll(/^CUENTAS_\w+_URL="([^"]+)"$/gm)].map(function (url) {
      return new URL(url[1]).pathname;
    });
    expect(rutas).toHaveLength(2);
    const servidor = await createServer({
      configFile: false,
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 0, hmr: false },
      plugins: [pluginTextosDesarrollo()],
    });
    try {
      await servidor.listen();
      for (const ruta of rutas) {
        const respuesta = await pedir(new URL(ruta, servidor.resolvedUrls?.local[0]));
        expect(respuesta.tipo).toBe('text/html; charset=utf-8');
        expect(respuesta.cuerpo).toContain('este no es un texto legal');
      }
    } finally {
      await servidor.close();
    }
  });

  it('no responde otras rutas ni forma parte del build', function () {
    expect(RUTA_TEXTOS_DESARROLLO).toBe('/textos-de-desarrollo');
    expect(paginaDeDesarrollo('otro')).toBeNull();
    expect(paginaDeDesarrollo('constructor')).toBeNull();
    expect(pluginTextosDesarrollo().apply).toBe('serve');
  });
});
