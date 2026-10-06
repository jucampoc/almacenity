import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', function () {
  let app: INestApplication<App>;

  beforeEach(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduloPrueba.createNestApplication();
    await app.init();
  });

  it('/salud (GET)', async function () {
    const respuesta = await request(app.getHttpServer()).get('/salud').expect(200);

    expect(respuesta.body).toMatchObject({ estado: 'ok', baseDatos: 'conectada' });
    expect(typeof (respuesta.body as { fecha: unknown }).fecha).toBe('string');
  });

  it('/inventario (GET) sin token en una ruta no registrada', async function () {
    await request(app.getHttpServer()).get('/inventario').expect(404);
  });

  afterEach(async function () {
    await app.close();
  });
});
