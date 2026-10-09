import 'dotenv/config';
import { Controller, Get, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { Publico } from './../src/comun/decoradores/publico.decorator';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const MENSAJE_SECRETO = 'detalle interno que no debe salir';

@Controller('prueba-errores')
class ControladorErrores {
  @Publico()
  @Get('interno')
  fallar(): never {
    throw new Error(MENSAJE_SECRETO);
  }
}

describe('Mensajes de error del framework en español (e2e)', function () {
  let app: NestExpressApplication;
  let tokenEncargada: string;

  function cuerpo(respuesta: request.Response) {
    return respuesta.body as { statusCode: number; message: string | string[]; error?: string };
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControladorErrores],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const sesion = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: '3000000001', contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    tokenEncargada = (sesion.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterAll(async function () {
    await app.close();
  });

  it('una ruta inexistente responde 404 en español', async function () {
    const respuesta = await request(app.getHttpServer())
      .get('/api/no-existe')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(404);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 404,
      message: 'El recurso solicitado no existe',
      error: 'Not Found',
    });
  });

  it('un JSON mal formado responde 400 en español', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Content-Type', 'application/json')
      .send('{"telefono":')
      .expect(400);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 400,
      message: 'El cuerpo de la petición no es un JSON válido',
      error: 'Bad Request',
    });
  });

  it('un cuerpo de más de 100 KB responde 413 en español', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/api/inventario/categorias')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ nombre: 'x'.repeat(200_000) }))
      .expect(413);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 413,
      message: 'La petición es demasiado grande',
      error: 'Payload Too Large',
    });
  });

  it('un error no controlado responde 500 en español sin pila ni mensaje interno', async function () {
    const registrar = jest.spyOn(Logger.prototype, 'error').mockImplementation(function () {
      return undefined;
    });

    const respuesta = await request(app.getHttpServer())
      .get('/api/prueba-errores/interno')
      .expect(500);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 500,
      message: 'Ocurrió un error inesperado. Intenta de nuevo.',
      error: 'Internal Server Error',
    });
    expect(respuesta.text).not.toContain(MENSAJE_SECRETO);
    expect(respuesta.text).not.toMatch(/\bat\s/);
    expect(registrar).toHaveBeenCalledWith(
      'Error no controlado en GET /api/prueba-errores/interno',
      expect.stringContaining(MENSAJE_SECRETO),
    );
    registrar.mockRestore();
  });

  it('los mensajes de validación siguen siendo arreglos en español', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/api/inventario/categorias')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .send({ nombre: '', otro: 1 })
      .expect(400);

    const mensajes = cuerpo(respuesta).message;
    expect(Array.isArray(mensajes)).toBe(true);
    expect([...mensajes].sort()).toEqual([
      'El nombre de la categoría es obligatorio',
      'La propiedad otro no está permitida',
    ]);
  });

  it('los mensajes propios en español no cambian', async function () {
    const respuesta = await request(app.getHttpServer())
      .get('/api/inventario/productos/999999')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(404);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 404,
      message: 'El producto no existe',
      error: 'Not Found',
    });
  });

  it('el 413 de fotos conserva su mensaje propio', async function () {
    const respuesta = await request(app.getHttpServer())
      .post('/api/inventario/productos/1/fotos')
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .attach('foto', Buffer.alloc(11 * 1024 * 1024), 'grande.jpg')
      .expect(413);

    expect(cuerpo(respuesta)).toEqual({
      statusCode: 413,
      message: 'La foto no puede pesar más de 10 MB',
      error: 'Payload Too Large',
    });
  });
});
