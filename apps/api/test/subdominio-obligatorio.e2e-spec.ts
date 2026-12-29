import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { request as solicitudHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { DOMINIO_E2E, hostDeEmpresa } from './dominio-e2e';
import { poolPropietario } from './propietario';
import { encabezadosSesionE2e, sesionCuentaE2e } from './sesion-cuenta-e2e';

const RUTAS_PRIVADAS = [
  '/api/seguridad/perfil',
  '/api/inventario/productos',
  '/api/push/configuracion',
];

describe('Rutas privadas solo en el dominio central (e2e)', function () {
  let app: NestExpressApplication;
  let token: string;
  let puerto: number;
  let otra: { id: number; subdominio: string };

  function privada(ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  function estadoTiempoReal(host?: string): Promise<number> {
    return new Promise(function (resolver, rechazar) {
      const solicitud = solicitudHttp(
        {
          host: '127.0.0.1',
          port: puerto,
          path: '/api/tiempo-real/eventos',
          headers: {
            Accept: 'text/event-stream',
            ...encabezadosSesionE2e(token),
            ...(host ? { Host: host } : {}),
          },
        },
        function (respuesta) {
          resolver(respuesta.statusCode ?? 0);
          solicitud.destroy();
        },
      );
      solicitud.on('error', function (error: NodeJS.ErrnoException) {
        if (error.code !== 'ECONNRESET') {
          rechazar(error);
        }
      });
      solicitud.end();
    });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.listen(0, '127.0.0.1');
    puerto = (app.getHttpServer().address() as AddressInfo).port;
    const subdominio = `obligatorio-${randomBytes(4).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ('Otra empresa', $1, now()) RETURNING id`,
      [subdominio],
    );
    otra = { id: rows[0].id, subdominio };
    token = await sesionCuentaE2e(app, process.env.SEMILLA_DUENO_TELEFONO);
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba([otra.id]);
    await app.close();
  });

  it('responden en el dominio central y en ninguna dirección de tienda, raíz o dominio ajeno', async function () {
    for (const ruta of RUTAS_PRIVADAS) {
      await privada(ruta).expect(200);
      for (const host of [
        hostDeEmpresa('principal'),
        hostDeEmpresa(otra.subdominio),
        hostDeEmpresa('no-existe-15f'),
        DOMINIO_E2E,
        `a.b.${DOMINIO_E2E}`,
        '127.0.0.1',
        'otro-dominio.co',
      ]) {
        await privada(ruta).set('Host', host).expect(404);
      }
    }
  });

  it('el tiempo real sigue la misma regla', async function () {
    expect(await estadoTiempoReal()).toBe(200);
    expect(await estadoTiempoReal(hostDeEmpresa('principal'))).toBe(404);
    expect(await estadoTiempoReal(hostDeEmpresa(otra.subdominio))).toBe(404);
  });

  it('EMPRESA_PUBLICA_LOCAL solo sirve a las rutas públicas', async function () {
    await request(app.getHttpServer()).get('/api/catalogo/categorias').expect(200);
    await privada('/api/seguridad/perfil').set('Host', 'localhost').expect(404);
  });
});
