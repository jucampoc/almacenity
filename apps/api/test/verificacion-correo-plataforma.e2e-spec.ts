import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MENSAJE_CREDENCIALES_PLATAFORMA } from './../src/plataforma/autenticacion/mensajes-plataforma';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { MENSAJE_VERIFICACION_NO_DISPONIBLE } from './../src/plataforma/verificacion-correo/consumo-verificacion-correo.service';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from './../src/plataforma/verificacion-correo/token-verificacion';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de verificacion de plataforma e2e';

describe('Verificación del correo del operador por la ruta de plataforma (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  const registrado: string[] = [];

  async function crearOperador(): Promise<{ id: number; correo: string }> {
    const correo = `verifica.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, actualizado_en)
       VALUES ('Operador por verificar', $1, $2, now()) RETURNING id`,
      [correo, hashFrase],
    );
    return { id: rows[0].id, correo };
  }

  async function emitir(operadorId: number, vencido = false): Promise<string> {
    const token = generarTokenVerificacion();
    await poolPropietario().query(
      vencido
        ? `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en, creado_en)
           VALUES ($1, $2, now() - interval '1 minute', now() - interval '25 hours')`
        : `INSERT INTO verificaciones_correo_operador (operador_id, token_hash, vence_en)
           VALUES ($1, $2, now() + interval '24 hours')`,
      [operadorId, calcularHashToken(token)],
    );
    return token;
  }

  function verificar(token: unknown, host = HOST_PLATAFORMA_E2E) {
    return request(app.getHttpServer())
      .post('/api/plataforma/verificacion-correo')
      .set('Host', host)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ token });
  }

  function iniciar(correo: string) {
    return request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE });
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    for (const nivel of ['log', 'error', 'warn', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(function (...args: unknown[]) {
        registrado.push(JSON.stringify(args));
      });
    }
    for (const nivel of ['log', 'error', 'warn', 'info', 'debug'] as const) {
      jest.spyOn(console, nivel).mockImplementation(function (...args: unknown[]) {
        registrado.push(JSON.stringify(args));
      });
    }
  });

  afterAll(async function () {
    jest.restoreAllMocks();
    await app.close();
  });

  it('sin verificar no inicia sesión; al verificar sí, y el token es de un solo uso', async function () {
    const operador = await crearOperador();
    const token = await emitir(operador.id);

    const antes = await iniciar(operador.correo).expect(401);
    const primera = await verificar(token).expect(200);
    const segunda = await verificar(token).expect(200);
    await iniciar(operador.correo).expect(200);

    expect(antes.body).toMatchObject({ message: MENSAJE_CREDENCIALES_PLATAFORMA });
    expect(primera.body).toEqual({ verificado: true });
    expect(segunda.body).toEqual({ verificado: false });
    for (const respuesta of [primera, segunda]) {
      expect(respuesta.text).not.toContain(token);
      expect(respuesta.text).not.toContain(calcularHashToken(token));
    }
  });

  it('un token vencido, inexistente o fuera de formato da la misma respuesta y no verifica', async function () {
    const operador = await crearOperador();
    const vencido = await emitir(operador.id, true);

    const respuestas = [
      await verificar(vencido).expect(200),
      await verificar(generarTokenVerificacion()).expect(200),
      await verificar('corto').expect(200),
    ];

    for (const respuesta of respuestas) {
      expect(respuesta.body).toEqual({ verificado: false });
    }
    await iniciar(operador.correo).expect(401);
  });

  it.each([
    ['sin token', {}],
    ['con un token que no es texto', { token: 42 }],
    ['con campos extra', { token: 'x', operadorId: 1 }],
  ])('una petición %s responde 400 sin consumir nada', async function (_caso, cuerpo) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/plataforma/verificacion-correo')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send(cuerpo)
      .expect(400);

    expect(respuesta.text).not.toMatch(/operadorId.*1|42/);
  });

  it.each([hostDeEmpresa('principal'), 'almacenity.prueba', 'localhost'])(
    'en el host %s responde 404 y no consume el token',
    async function (host) {
      const operador = await crearOperador();
      const token = await emitir(operador.id);

      await verificar(token, host).expect(404);

      await verificar(token).expect(200, { verificado: true });
    },
  );

  it('sin el Origin de la plataforma responde 403 y no consume el token', async function () {
    const operador = await crearOperador();
    const token = await emitir(operador.id);

    await request(app.getHttpServer())
      .post('/api/plataforma/verificacion-correo')
      .set('Host', HOST_PLATAFORMA_E2E)
      .send({ token })
      .expect(403);

    await verificar(token).expect(200, { verificado: true });
  });

  it('si la base no está disponible responde 503 con un mensaje fijo, distinto del token inválido', async function () {
    const operador = await crearOperador();
    const token = await emitir(operador.id);
    const conexion = app.get(ConexionPlataformaService);
    const espia = jest.spyOn(conexion, 'ejecutar').mockRejectedValueOnce(new Error('caída'));

    const respuesta = await verificar(token).expect(503);
    espia.mockRestore();

    expect(respuesta.body).toEqual({
      statusCode: 503,
      message: MENSAJE_VERIFICACION_NO_DISPONIBLE,
      error: 'Service Unavailable',
    });
    await verificar(token).expect(200, { verificado: true });
  });

  it('ni los registros ni la consola contienen tokens ni sus hashes', async function () {
    const operador = await crearOperador();
    const token = await emitir(operador.id);
    await verificar(token).expect(200);

    const texto = registrado.join('\n');
    expect(texto).not.toContain(token);
    expect(texto).not.toContain(calcularHashToken(token));
  });
});
