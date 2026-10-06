import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('SeguridadController (e2e)', function () {
  let app: INestApplication<App>;
  const telefono = process.env.SEMILLA_DUENO_TELEFONO as string;
  const contrasena = process.env.SEMILLA_DUENO_CONTRASENA as string;

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduloPrueba.createNestApplication();
    await app.init();
  });

  it('inicia sesión con el dueño de la semilla', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);

    const cuerpo = respuesta.body as { tokenAcceso: string; usuario: { rol: string } };
    expect(cuerpo.tokenAcceso.split('.')).toHaveLength(3);
    expect(cuerpo.usuario.rol).toBe('dueno');
    expect(respuesta.text).not.toContain('contrasena');
  });

  it('responde 401 con contraseña incorrecta', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: 'contrasena-incorrecta' })
      .expect(401);

    expect(respuesta.text).not.toContain('contrasena');
  });

  it('responde 401 con teléfono inexistente', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/seguridad/iniciar-sesion')
      .send({ telefono: '3999999999', contrasena })
      .expect(401);

    expect(respuesta.text).not.toContain('contrasena');
  });

  afterAll(async function () {
    await app.close();
  });
});
