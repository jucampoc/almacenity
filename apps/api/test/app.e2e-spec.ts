import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';

describe('AppController (e2e)', function () {
  let app: NestExpressApplication;

  beforeEach(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  it('/api/salud (GET)', async function () {
    const respuesta = await request(app.getHttpServer()).get('/api/salud').expect(200);

    expect(respuesta.body).toMatchObject({ estado: 'ok', baseDatos: 'conectada' });
    expect(typeof (respuesta.body as { fecha: unknown }).fecha).toBe('string');
  });

  it('/api/inventario (GET) sin token en una ruta no registrada', async function () {
    await request(app.getHttpServer()).get('/api/inventario').expect(404);
  });

  afterEach(async function () {
    await app.close();
  });
});
