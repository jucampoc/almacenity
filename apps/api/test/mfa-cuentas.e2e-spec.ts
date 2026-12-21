import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { HOST_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';

describe('MFA de cuentas centrales (e2e)', function () {
  let app: NestExpressApplication;

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  it.each([HOST_CENTRAL_E2E, hostDeEmpresa('principal')])(
    'no acepta el inicio telefónico heredado en %s',
    async function (host) {
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', host)
        .send({ telefono: '3990062001', contrasena: 'clave-cualquiera' })
        .expect(404);
    },
  );

  afterAll(async function () {
    await app.close();
  });
});
