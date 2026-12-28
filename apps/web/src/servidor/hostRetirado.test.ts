// @vitest-environment node
import { get } from 'node:http';
import { createServer } from 'vite';
import { HOST_RETIRADO, pluginHostRetirado } from './hostRetirado';

function pedirEstado(url: URL, host: string): Promise<number | undefined> {
  return new Promise(function (resolver, rechazar) {
    get(url, { headers: { host, accept: 'text/html' } }, function (respuesta) {
      respuesta.resume();
      resolver(respuesta.statusCode);
    }).on('error', rechazar);
  });
}

describe('host retirado de la plataforma', function () {
  it('admin.localhost responde 404 y el origen central y las tiendas siguen respondiendo', async function () {
    const servidor = await createServer({
      configFile: false,
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 0, hmr: false },
      plugins: [pluginHostRetirado()],
    });
    try {
      await servidor.listen();
      const url = new URL('/iniciar-sesion', servidor.resolvedUrls?.local[0]);
      expect(await pedirEstado(url, `${HOST_RETIRADO}:5173`)).toBe(404);
      expect(await pedirEstado(url, 'localhost:5173')).toBe(200);
      expect(await pedirEstado(url, 'supertoys.localhost:5173')).toBe(200);
    } finally {
      await servidor.close();
    }
  });
});
