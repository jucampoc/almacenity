import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { HOST_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';

describe('acceso de cuentas por empresa (e2e)', function () {
  let app: NestExpressApplication;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  it.each([hostDeEmpresa('principal'), HOST_CENTRAL_E2E])(
    'no acepta el inicio heredado por teléfono en el host %s',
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
