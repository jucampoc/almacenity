// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as crearServidorHttp, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { crearProxyApi, DESTINO_API } from './proxyApi';

interface PeticionRecibida {
  host: string | undefined;
  reenviado: string | undefined;
  url: string | undefined;
}

const RESPUESTAS: Record<string, unknown> = {
  tienda: { whatsappBodega: '573001110001', catalogo: ['TIENDA-001'] },
  bodega: { whatsappBodega: '573002220002', catalogo: ['BODEGA-001'] },
};

function subdominioDe(host: string | undefined): string {
  return (host ?? '').split(':')[0].replace(/\.localhost$/, '');
}

function obtener(
  puerto: number,
  ruta: string,
  encabezados: Record<string, string>,
): Promise<{ estado: number; cuerpo: unknown }> {
  return new Promise(function (resolver, rechazar) {
    const peticion = request(
      { host: '127.0.0.1', port: puerto, path: ruta, headers: encabezados },
      function (respuesta) {
        let texto = '';
        respuesta.setEncoding('utf8');
        respuesta.on('data', function (parte: string) {
          texto += parte;
        });
        respuesta.on('end', function () {
          resolver({ estado: respuesta.statusCode ?? 0, cuerpo: JSON.parse(texto) as unknown });
        });
      },
    );
    peticion.on('error', rechazar);
    peticion.end();
  });
}

describe('proxy /api del servidor de desarrollo', function () {
  const recibidas: PeticionRecibida[] = [];
  let api: Server;
  let vite: ViteDevServer;
  let raiz: string;
  let puertoVite: number;

  beforeAll(async function () {
    api = crearServidorHttp(function (solicitud, respuesta) {
      recibidas.push({
        host: solicitud.headers.host,
        reenviado: solicitud.headers['x-forwarded-host'] as string | undefined,
        url: solicitud.url,
      });
      const cuerpo = RESPUESTAS[subdominioDe(solicitud.headers.host)];
      respuesta.writeHead(cuerpo ? 200 : 404, { 'Content-Type': 'application/json' });
      respuesta.end(JSON.stringify(cuerpo ?? { message: 'La empresa no existe' }));
    });
    await new Promise<void>(function (resolver) {
      api.listen(0, '127.0.0.1', resolver);
    });
    const destino = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
    raiz = mkdtempSync(join(tmpdir(), 'almacenity-proxy-'));
    vite = await createServer({
      configFile: false,
      root: raiz,
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
        hmr: false,
        proxy: crearProxyApi(destino),
      },
    });
    await vite.listen();
    puertoVite = (vite.httpServer?.address() as AddressInfo).port;
  });

  afterAll(async function () {
    await vite.close();
    await new Promise<void>(function (resolver) {
      api.close(function () {
        resolver();
      });
    });
    rmSync(raiz, { recursive: true, force: true });
  });

  beforeEach(function () {
    recibidas.length = 0;
  });

  it('apunta por defecto a la API local y conserva el host del navegador', function () {
    expect(crearProxyApi()).toEqual({
      '/api': { target: DESTINO_API, changeOrigin: false, xfwd: false },
    });
  });

  it('cada subdominio recibe la configuración y el catálogo de su empresa, porque la API ve el mismo host', async function () {
    const tienda = await obtener(puertoVite, '/api/configuracion/publica', {
      Host: `tienda.localhost:${puertoVite}`,
    });
    const bodega = await obtener(puertoVite, '/api/catalogo/productos', {
      Host: `bodega.localhost:${puertoVite}`,
    });

    expect(tienda).toEqual({ estado: 200, cuerpo: RESPUESTAS.tienda });
    expect(bodega).toEqual({ estado: 200, cuerpo: RESPUESTAS.bodega });
    expect(recibidas).toEqual([
      {
        host: `tienda.localhost:${puertoVite}`,
        reenviado: undefined,
        url: '/api/configuracion/publica',
      },
      {
        host: `bodega.localhost:${puertoVite}`,
        reenviado: undefined,
        url: '/api/catalogo/productos',
      },
    ]);
  });

  it('el proxy no agrega X-Forwarded-Host ni cambia el host según la consulta', async function () {
    await obtener(puertoVite, '/api/catalogo/productos?empresaId=2&empresa=bodega', {
      Host: `tienda.localhost:${puertoVite}`,
    });

    expect(recibidas).toEqual([
      {
        host: `tienda.localhost:${puertoVite}`,
        reenviado: undefined,
        url: '/api/catalogo/productos?empresaId=2&empresa=bodega',
      },
    ]);
  });

  it('un subdominio sin empresa recibe el 404 de la API, sin elegir otra empresa', async function () {
    const respuesta = await obtener(puertoVite, '/api/catalogo/productos', {
      Host: `desconocida.localhost:${puertoVite}`,
    });

    expect(respuesta).toEqual({ estado: 404, cuerpo: { message: 'La empresa no existe' } });
  });
});
