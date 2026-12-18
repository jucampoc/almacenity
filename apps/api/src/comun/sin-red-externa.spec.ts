import { connect } from 'node:net';
import { connect as conectarTls } from 'node:tls';
import { discovery } from 'openid-client';
import { exigirSinIntentosExternos, tomarIntentosExternos } from '../../test/sin-red-externa';

describe('bloqueo de conexiones externas en las pruebas', function () {
  it('corta fetch, TLS, TCP y el descubrimiento de OpenID, y hace fallar la prueba', async function () {
    await expect(fetch('https://accounts.google.com/')).rejects.toThrow();
    await expect(
      discovery(new URL('https://accounts.google.com'), 'cliente-ficticio'),
    ).rejects.toThrow();
    expect(function () {
      conectarTls({ host: 'oauth2.googleapis.com', port: 443 });
    }).toThrow(/host externo/);
    expect(function () {
      connect(25, 'correo.ejemplo.test');
    }).toThrow(/host externo/);
    expect(exigirSinIntentosExternos).toThrow(
      /accounts\.google\.com, accounts\.google\.com, oauth2\.googleapis\.com, correo\.ejemplo\.test/,
    );
    expect(tomarIntentosExternos()).toEqual([]);
  });

  it('permite el equipo local', async function () {
    const cierre = new Promise<string>(function (resolver) {
      connect(1, '127.0.0.1').on('error', function (error) {
        resolver((error as NodeJS.ErrnoException).code ?? '');
      });
    });
    await expect(cierre).resolves.toBe('ECONNREFUSED');
  });
});
