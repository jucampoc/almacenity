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

  function iniciarSesion(cuerpo: object) {
    return request(app.getHttpServer()).post('/seguridad/iniciar-sesion').send(cuerpo);
  }

  function mensajes(cuerpo: unknown): string[] {
    return (cuerpo as { message: string[] }).message;
  }

  it('responde 400 con cuerpo vacío', async function () {
    const respuesta = await iniciarSesion({}).expect(400);

    expect(mensajes(respuesta.body)).toEqual(
      expect.arrayContaining(['El teléfono es obligatorio', 'La contraseña es obligatoria']),
    );
  });

  it('responde 400 sin teléfono', async function () {
    const respuesta = await iniciarSesion({ contrasena }).expect(400);

    expect(mensajes(respuesta.body)).toEqual(
      expect.arrayContaining(['El teléfono debe ser un texto', 'El teléfono es obligatorio']),
    );
  });

  it('responde 400 con contraseña numérica', async function () {
    const respuesta = await iniciarSesion({ telefono, contrasena: 123456 }).expect(400);

    expect(mensajes(respuesta.body)).toContain('La contraseña debe ser un texto');
  });

  it('responde 400 con un campo no permitido', async function () {
    const respuesta = await iniciarSesion({ telefono, contrasena, rol: 'dueno' }).expect(400);

    expect(mensajes(respuesta.body)).toContain('property rol should not exist');
  });

  it('responde 400 con una contraseña de 73 caracteres', async function () {
    const respuesta = await iniciarSesion({ telefono, contrasena: 'a'.repeat(73) }).expect(400);

    expect(mensajes(respuesta.body)).toContain('La contraseña no puede tener más de 72 caracteres');
  });

  afterAll(async function () {
    await app.close();
  });
});
