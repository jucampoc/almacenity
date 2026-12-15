import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  AntesDeMfa,
  CLAVE_RUTA_PLATAFORMA,
  ControladorPlataforma,
  CuentaPropiaPlataforma,
  PREFIJO_RUTAS_PLATAFORMA,
} from './../src/comun/decoradores/plataforma.decorator';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import {
  CODIGO_MFA_PENDIENTE,
  MENSAJE_CREDENCIALES_PLATAFORMA,
  MENSAJE_ORIGEN_NO_PERMITIDO,
  MENSAJE_SESION_PLATAFORMA_INVALIDA,
} from './../src/plataforma/autenticacion/mensajes-plataforma';
import type { PrismaClient } from './../src/generated/prisma/client';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso de plataforma e2e';
const PREFIJO_TELEFONO = '3990061';
const CONTRASENA_EMPRESA = 'clave-plataforma-e2e';
const HOST_EMPRESA = hostDeEmpresa('principal');
const MENSAJE_RECURSO_INEXISTENTE = 'El recurso solicitado no existe';

@ControladorPlataforma()
@CuentaPropiaPlataforma()
@Controller('plataforma/prueba-mfa')
class PruebaMfaController {
  @Get()
  exigeMfa() {
    return { ok: true };
  }

  @AntesDeMfa()
  @Get('previa')
  previa() {
    return { ok: true };
  }
}

@Controller('plataforma/prueba-sin-marca')
class PruebaSinMarcaController {
  @Get()
  sinMarca() {
    return { ok: true };
  }
}

interface OperadorPrueba {
  id: number;
  correo: string;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

function cookieDe(respuesta: request.Response): { valor: string; texto: string } {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const texto = (cabecera ?? []).find(function (linea) {
    return linea.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  });
  if (!texto) {
    throw new Error('La respuesta no fijó la cookie de plataforma.');
  }
  return { valor: texto.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0], texto };
}

describe('Inicio de sesión de plataforma y guard exclusivo (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let hashFrase: string;
  let tokenEmpresa: string;

  async function crearOperador(
    opciones: { verificado?: boolean; activo?: boolean } = {},
  ): Promise<OperadorPrueba> {
    const correo = `plataforma.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, activo, actualizado_en)
       VALUES ('Operador e2e', $1, $2, CASE WHEN $3 THEN now() END, $4, now()) RETURNING id`,
      [correo, hashFrase, opciones.verificado ?? true, opciones.activo ?? true],
    );
    return { id: rows[0].id, correo };
  }

  function iniciar(cuerpo: object, host = HOST_PLATAFORMA_E2E, origen = ORIGEN_PLATAFORMA_E2E) {
    return request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', host)
      .set('Origin', origen)
      .send(cuerpo);
  }

  async function entrar(operador: OperadorPrueba): Promise<string> {
    const respuesta = await iniciar({ correo: operador.correo, contrasena: FRASE }).expect(200);
    return cookieDe(respuesta).valor;
  }

  function consultar(ruta: string, sesion?: string, host = HOST_PLATAFORMA_E2E) {
    const peticion = request(app.getHttpServer()).get(ruta).set('Host', host);
    return sesion ? peticion.set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`) : peticion;
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
      controllers: [PruebaMfaController, PruebaSinMarcaController],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await prisma.usuario.create({
      data: {
        nombre: 'Dueño plataforma e2e',
        telefono: `${PREFIJO_TELEFONO}001`,
        ...(await asignacionDeRol('dueno')),
        contrasenaHash: await hash(CONTRASENA_EMPRESA, 4),
      },
    });
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_EMPRESA)
      .send({ telefono: `${PREFIJO_TELEFONO}001`, contrasena: CONTRASENA_EMPRESA })
      .expect(200);
    tokenEmpresa = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterAll(async function () {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await app.close();
  });

  it('inicia sesión en el origen reservado con una cookie segura y guarda solo el hash', async function () {
    const operador = await crearOperador();

    const respuesta = await iniciar({
      correo: `  ${operador.correo.toUpperCase()} `,
      contrasena: FRASE,
    }).expect(200);
    const { valor, texto } = cookieDe(respuesta);

    expect(respuesta.body).toEqual({ mfaCompletado: false, venceEn: expect.any(String) as string });
    expect(respuesta.text).not.toContain(valor);
    expect(respuesta.headers['cache-control']).toBe('no-store');
    expect(valor).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(texto).toMatch(/; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/);
    expect(texto).not.toMatch(/Domain=/i);
    const maximo = Number(/Max-Age=(\d+)/.exec(texto)?.[1]);
    expect(maximo).toBeGreaterThan(12 * 3600 - 60);
    expect(maximo).toBeLessThanOrEqual(12 * 3600);
    const { rows } = await poolPropietario().query<{ hash: string }>(
      'SELECT identificador_hash AS "hash" FROM sesiones_operador WHERE operador_id = $1',
      [operador.id],
    );
    expect(rows).toEqual([{ hash: sha256(valor) }]);
  });

  it('la sesión actual devuelve solo datos del operador y la cookie de otro navegador no cambia', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    const respuesta = await consultar('/api/plataforma/sesion', sesion).expect(200);

    expect(respuesta.body).toEqual({
      operador: { id: operador.id, nombre: 'Operador e2e', correo: operador.correo },
      mfaCompletado: false,
      venceEn: expect.any(String) as string,
      permisos: [],
    });
  });

  it('cada validación correcta renueva la actividad en el servidor', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);
    await poolPropietario().query(
      `UPDATE sesiones_operador SET ultima_actividad_en = creada_en WHERE identificador_hash = $1`,
      [sha256(sesion)],
    );

    await consultar('/api/plataforma/sesion', sesion).expect(200);

    const { rows } = await poolPropietario().query<{ renovada: boolean }>(
      `SELECT ultima_actividad_en > creada_en AS "renovada" FROM sesiones_operador WHERE identificador_hash = $1`,
      [sha256(sesion)],
    );
    expect(rows[0].renovada).toBe(true);
  });

  it('correo inexistente, sin verificar, inactivo o contraseña errónea reciben el mismo 401', async function () {
    const sinVerificar = await crearOperador({ verificado: false });
    const inactivo = await crearOperador({ activo: false });
    const valido = await crearOperador();
    const cuerpos = [
      { correo: 'nadie.existe@prueba.co', contrasena: FRASE },
      { correo: sinVerificar.correo, contrasena: FRASE },
      { correo: inactivo.correo, contrasena: FRASE },
      { correo: valido.correo, contrasena: `${FRASE}!` },
    ];

    const respuestas = [];
    for (const cuerpo of cuerpos) {
      respuestas.push(await iniciar(cuerpo).expect(401));
    }

    for (const respuesta of respuestas) {
      expect(respuesta.body).toEqual({
        statusCode: 401,
        message: MENSAJE_CREDENCIALES_PLATAFORMA,
        error: 'Unauthorized',
      });
      expect(respuesta.headers['set-cookie']).toBeUndefined();
    }
    const { rows } = await poolPropietario().query<{ total: number }>(
      'SELECT count(*)::int AS "total" FROM sesiones_operador WHERE operador_id = ANY ($1::int[])',
      [[sinVerificar.id, inactivo.id, valido.id]],
    );
    expect(rows[0].total).toBe(0);
  });

  it.each([
    ['un subdominio de empresa', HOST_EMPRESA],
    ['el dominio sin subdominio', 'almacenity.prueba'],
    ['localhost', 'localhost'],
    ['otro dominio', 'admin.otro.co'],
  ])(
    'en %s las rutas de plataforma responden el 404 de una ruta inexistente',
    async function (_caso, host) {
      const operador = await crearOperador();
      const sesion = await entrar(operador);
      const inexistente = await request(app.getHttpServer())
        .get('/api/no-existe-e2e')
        .set('Host', host);

      const inicio = await iniciar({ correo: operador.correo, contrasena: FRASE }, host).expect(
        404,
      );
      const actual = await consultar('/api/plataforma/sesion', sesion, host).expect(404);

      expect(inicio.body).toEqual(inexistente.body);
      expect(actual.body).toEqual(inexistente.body);
      expect(inicio.body).toMatchObject({ message: MENSAJE_RECURSO_INEXISTENTE });
      expect(inicio.headers['set-cookie']).toBeUndefined();
    },
  );

  it.each([
    ['sin Origin', null],
    ['con el origen de una empresa', `https://${HOST_EMPRESA}`],
    ['con http en lugar de https', `http://${HOST_PLATAFORMA_E2E}`],
  ])('una escritura %s responde 403 y no crea sesión', async function (_caso, origen) {
    const operador = await crearOperador();
    const peticion = request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E);

    const respuesta = await (origen ? peticion.set('Origin', origen) : peticion)
      .send({ correo: operador.correo, contrasena: FRASE })
      .expect(403);

    expect(respuesta.body).toMatchObject({ message: MENSAJE_ORIGEN_NO_PERMITIDO });
    const { rows } = await poolPropietario().query<{ total: number }>(
      'SELECT count(*)::int AS "total" FROM sesiones_operador WHERE operador_id = $1',
      [operador.id],
    );
    expect(rows[0].total).toBe(0);
  });

  it('el token de empresa no sirve en plataforma ni la cookie de plataforma en rutas de empresa', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    const conToken = await consultar('/api/plataforma/sesion')
      .set('Authorization', `Bearer ${tokenEmpresa}`)
      .expect(401);
    const tokenComoCookie = await consultar('/api/plataforma/sesion', tokenEmpresa).expect(401);
    for (const host of [HOST_EMPRESA, 'localhost', HOST_PLATAFORMA_E2E]) {
      await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', host)
        .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
        .expect(401);
      await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', host)
        .set('Authorization', `Bearer ${sesion}`)
        .expect(401);
    }

    expect(conToken.body).toMatchObject({ message: MENSAJE_SESION_PLATAFORMA_INVALIDA });
    expect(tokenComoCookie.body).toMatchObject({ message: MENSAJE_SESION_PLATAFORMA_INVALIDA });
  });

  it('el token de empresa en el host de plataforma no da acceso a rutas de empresa', async function () {
    await request(app.getHttpServer())
      .get('/api/seguridad/perfil')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Authorization', `Bearer ${tokenEmpresa}`)
      .expect(401);
  });

  it('cerrar la sesión la invalida y borra la cookie', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    const respuesta = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/cerrar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .expect(204);

    expect(cookieDe(respuesta).texto).toMatch(/^__Host-almacenity_plataforma=; .*Max-Age=0/);
    await consultar('/api/plataforma/sesion', sesion).expect(401);
    const { rows } = await poolPropietario().query<{ motivo: string }>(
      'SELECT motivo_cierre::text AS "motivo" FROM sesiones_operador WHERE identificador_hash = $1',
      [sha256(sesion)],
    );
    expect(rows).toEqual([{ motivo: 'cierre' }]);
  });

  it('iniciar sesión de nuevo en el mismo navegador cierra la sesión anterior', async function () {
    const operador = await crearOperador();
    const anterior = await entrar(operador);

    const respuesta = await iniciar({ correo: operador.correo, contrasena: FRASE })
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${anterior}`)
      .expect(200);

    await consultar('/api/plataforma/sesion', anterior).expect(401);
    await consultar('/api/plataforma/sesion', cookieDe(respuesta).valor).expect(200);
  });

  it('subir la versión de credencial (restablecer o desactivar) invalida la sesión', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    await poolPropietario().query(
      'UPDATE operadores_plataforma SET version_credencial = version_credencial + 1 WHERE id = $1',
      [operador.id],
    );

    await consultar('/api/plataforma/sesion', sesion).expect(401);
  });

  it('sin MFA completo la sesión solo pasa por las rutas previas al MFA', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    const denegada = await consultar('/api/plataforma/prueba-mfa', sesion).expect(403);
    await consultar('/api/plataforma/prueba-mfa/previa', sesion).expect(200);
    await poolPropietario().query(
      'UPDATE sesiones_operador SET mfa_completado_en = now() WHERE identificador_hash = $1',
      [sha256(sesion)],
    );
    await consultar('/api/plataforma/prueba-mfa', sesion).expect(200);

    expect(denegada.body).toMatchObject({ statusCode: 403, codigo: CODIGO_MFA_PENDIENTE });
  });

  it('una ruta bajo /api/plataforma sin la marca responde 404 aunque haya sesión', async function () {
    const operador = await crearOperador();
    const sesion = await entrar(operador);

    await consultar('/api/plataforma/prueba-sin-marca', sesion).expect(404);
    await consultar('/api/plataforma/prueba-sin-marca', undefined, HOST_EMPRESA)
      .set('Authorization', `Bearer ${tokenEmpresa}`)
      .expect(404);
  });

  it('la marca está en todos los controladores de /api/plataforma y en ningún otro', function () {
    const descubrimiento = app.get(DiscoveryService);
    const errores: string[] = [];
    for (const envoltorio of descubrimiento.getControllers()) {
      const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
      if (!clase || clase === PruebaSinMarcaController) {
        continue;
      }
      const rutas = [Reflect.getMetadata(PATH_METADATA, clase) as string | string[]].flat();
      const dePlataforma = rutas.some(function (ruta) {
        const limpia = (ruta ?? '').replace(/^\/+/, '');
        return (
          limpia === PREFIJO_RUTAS_PLATAFORMA || limpia.startsWith(`${PREFIJO_RUTAS_PLATAFORMA}/`)
        );
      });
      const marcada = Reflect.getMetadata(CLAVE_RUTA_PLATAFORMA, clase) === true;
      if (dePlataforma !== marcada) {
        errores.push(clase.name);
      }
    }

    expect(errores).toEqual([]);
  });
});
