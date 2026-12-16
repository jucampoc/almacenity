// @vitest-environment node
import { readFileSync } from 'node:fs';
import { get } from 'node:http';
import { build, createServer, type Rollup } from 'vite';
import { CABECERAS_WEB, pluginPoliticaScripts, POLITICA_SCRIPTS } from './privacidad';

const ENTRADA = 'virtual:entrada';

describe('cabeceras y política de scripts de la web (D233)', function () {
  it('el servidor de Vite responde con Referrer-Policy: no-referrer', async function () {
    const servidor = await createServer({
      configFile: false,
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 0, headers: CABECERAS_WEB, hmr: false },
    });
    try {
      await servidor.listen();
      const direccion = `${servidor.resolvedUrls?.local[0]}confirmar-registro?empresa=bodega`;
      const politica = await new Promise(function (resolver, rechazar) {
        get(direccion, { headers: { accept: 'text/html' } }, function (respuesta) {
          respuesta.resume();
          resolver(respuesta.headers['referrer-policy']);
        }).on('error', rechazar);
      });
      expect(politica).toBe('no-referrer');
    } finally {
      await servidor.close();
    }
  });

  it('la página base pide no enviar Referer antes de cargar nada y no trae recursos de terceros', function () {
    const pagina = readFileSync('index.html', 'utf8');
    const politica = pagina.indexOf('<meta name="referrer" content="no-referrer" />');
    const recursos = [...pagina.matchAll(/(?:src|href)="([^"]*)"/g)];
    expect(politica).toBeGreaterThan(-1);
    expect(recursos.length).toBeGreaterThan(0);
    for (const recurso of recursos) {
      expect(recurso[1]).toMatch(/^\/(?!\/)/);
      expect(recurso.index).toBeGreaterThan(politica);
    }
  });

  it('el build agrega la política que bloquea scripts de terceros', async function () {
    const salida = (await build({
      configFile: false,
      logLevel: 'silent',
      build: { write: false, rollupOptions: { input: 'index.html' } },
      plugins: [
        {
          name: 'entrada-vacia',
          enforce: 'pre',
          resolveId: function (id) {
            return id.endsWith('/src/main.tsx') ? ENTRADA : null;
          },
          load: function (id) {
            return id === ENTRADA ? 'export {}' : null;
          },
        },
        pluginPoliticaScripts(),
      ],
    })) as Rollup.RollupOutput;
    const pagina = salida.output.find(function (archivo) {
      return archivo.fileName === 'index.html';
    }) as Rollup.OutputAsset;
    expect(String(pagina.source).replaceAll('&#39;', "'")).toContain(
      `content="${POLITICA_SCRIPTS}"`,
    );
  });
});
