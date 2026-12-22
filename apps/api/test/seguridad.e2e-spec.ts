import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';

describe('rutas heredadas de autenticación', function () {
  let app: NestExpressApplication;

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  it('el endpoint de inicio por teléfono ya no está disponible', async function () {
    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: '3999999999', contrasena: 'credencial-cualquiera' })
      .expect(404);
  });

  afterAll(async function () {
    await app.close();
  });
});
