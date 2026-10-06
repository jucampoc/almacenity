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

  afterEach(async function () {
    await app.close();
  });
});
