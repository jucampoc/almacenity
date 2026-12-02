import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { Controller, Get, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  ControladorPlataforma,
  CuentaPropiaPlataforma,
} from './../src/comun/decoradores/plataforma.decorator';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { CODIGO_MFA_PENDIENTE } from './../src/plataforma/autenticacion/mensajes-plataforma';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso con segundo factor e2e';
const PRIVILEGIO_INSUFICIENTE = '42501';
const FUNCIONES = [
  'estado_mfa_operador(text)',
  'registrar_totp_operador(text, text)',
  'totp_operador(text)',
  'confirmar_totp_operador(text, text, bigint, text[])',
  'verificar_totp_operador(text, text, bigint)',
  'usar_codigo_recuperacion_operador(text, text, text)',
  'regenerar_codigos_recuperacion_operador(text, text[])',
];
const INTERNAS = [
  'sesion_operador_para_mfa(text)',
  'rotar_sesion_operador_mfa(integer, text)',
  'codigos_recuperacion_validos(text[])',
];

@ControladorPlataforma()
@CuentaPropiaPlataforma()
@Controller('plataforma/prueba-administrativa')
class PruebaAdministrativaController {
  @Get()
  operar() {
    return { ok: true };
  }
}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

function cookieDe(respuesta: request.Response): string | null {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  });
  return linea ? linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0] : null;
}

describe('MFA de operadores con TOTP y códigos de recuperación (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  const registrado: string[] = [];

  async function crearOperador(): Promise<{ id: number; correo: string }> {
    const correo = `mfa.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
       VALUES ('Operador MFA', $1, $2, now(), now()) RETURNING id`,
      [correo, hashFrase],
    );
    return { id: rows[0].id, correo };
  }

  async function entrar(correo: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    return cookieDe(respuesta) as string;
  }

  function enviar(ruta: string, sesion: string, cuerpo?: object) {
    const peticion = request(app.getHttpServer())
      .post(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  }

  function consultar(ruta: string, sesion: string) {
    return request(app.getHttpServer())
      .get(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  async function operadorConTotp(): Promise<{
    correo: string;
    id: number;
    secreto: string;
    codigos: string[];
    sesion: string;
    paso: number;
  }> {
    const operador = await crearOperador();
    const inicial = await entrar(operador.correo);
    const registro = await enviar('/api/plataforma/mfa/totp', inicial).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    const paso = pasoDeTiempo(Date.now());
    const confirmacion = await enviar('/api/plataforma/mfa/totp/confirmar', inicial, {
      codigo: codigoTotp(secreto, paso),
    }).expect(200);
    return {
      ...operador,
      secreto,
      codigos: (confirmacion.body as { codigosRecuperacion: string[] }).codigosRecuperacion,
      sesion: cookieDe(confirmacion) as string,
      paso,
    };
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [PruebaAdministrativaController],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    for (const nivel of ['log', 'error', 'warn', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, nivel).mockImplementation(function (...args: unknown[]) {
        registrado.push(JSON.stringify(args));
      });
    }
  });

  afterAll(async function () {
    jest.restoreAllMocks();
    await app.close();
  });

  it('sin factor confirmado no hay operaciones administrativas; al confirmar el TOTP se rota la sesión', async function () {
    const operador = await crearOperador();
    const inicial = await entrar(operador.correo);

    const sinFactor = await consultar('/api/plataforma/prueba-administrativa', inicial).expect(403);
    expect(sinFactor.body).toMatchObject({ codigo: CODIGO_MFA_PENDIENTE });
    await consultar('/api/plataforma/mfa', inicial).expect(200, {
      mfaCompletado: false,
      totp: 'sin_registrar',
      codigosRecuperacionDisponibles: 0,
      passkeys: 0,
    });

    const registro = await enviar('/api/plataforma/mfa/totp', inicial).expect(200);
    const { secreto, uri } = registro.body as { secreto: string; uri: string };
    expect(uri).toContain(`secret=${secreto}`);
    expect(registro.headers['cache-control']).toBe('no-store');
    await consultar('/api/plataforma/prueba-administrativa', inicial).expect(403);
    const estadoPendiente = await consultar('/api/plataforma/mfa', inicial).expect(200);
    expect(estadoPendiente.body).toEqual({
      mfaCompletado: false,
      totp: 'pendiente',
      codigosRecuperacionDisponibles: 0,
      passkeys: 0,
    });
    expect(estadoPendiente.text).not.toContain(secreto);

    await enviar('/api/plataforma/mfa/totp/confirmar', inicial, { codigo: '000000' }).expect(400);
    const confirmacion = await enviar('/api/plataforma/mfa/totp/confirmar', inicial, {
      codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())),
    }).expect(200);
    const nueva = cookieDe(confirmacion) as string;
    const codigos = (confirmacion.body as { codigosRecuperacion: string[] }).codigosRecuperacion;

    expect(codigos).toHaveLength(10);
    expect(nueva).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nueva).not.toBe(inicial);
    await consultar('/api/plataforma/prueba-administrativa', inicial).expect(401);
    await consultar('/api/plataforma/prueba-administrativa', nueva).expect(200, { ok: true });
    const { rows } = await poolPropietario().query<{
      hash: string;
      motivo: string | null;
      vence: Date;
      version: number;
      mfa: boolean;
    }>(
      `SELECT identificador_hash AS "hash", motivo_cierre::text AS "motivo", vence_en AS "vence",
              version_credencial AS "version", mfa_completado_en IS NOT NULL AS "mfa"
       FROM sesiones_operador WHERE operador_id = $1 ORDER BY id`,
      [operador.id],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ hash: sha256(inicial), motivo: 'rotacion', mfa: false });
    expect(rows[1]).toMatchObject({ hash: sha256(nueva), motivo: null, mfa: true });
    expect(rows[1].vence.getTime()).toBe(rows[0].vence.getTime());
    expect(rows[1].version).toBe(rows[0].version);
    await consultar('/api/plataforma/mfa', nueva).expect(200, {
      mfaCompletado: true,
      totp: 'confirmado',
      codigosRecuperacionDisponibles: 10,
      passkeys: 0,
    });
  });

  it('el TOTP acepta un paso posterior y rechaza el código ya usado o uno inválido', async function () {
    const operador = await operadorConTotp();
    const sesion = await entrar(operador.correo);

    await enviar('/api/plataforma/mfa/totp/verificar', sesion, {
      codigo: codigoTotp(operador.secreto, operador.paso),
    }).expect(400);
    await enviar('/api/plataforma/mfa/totp/verificar', sesion, { codigo: '12345' }).expect(400);
    const verificada = await enviar('/api/plataforma/mfa/totp/verificar', sesion, {
      codigo: codigoTotp(operador.secreto, operador.paso + 1),
    }).expect(200, { mfaCompletado: true });
    const nueva = cookieDe(verificada) as string;
    await consultar('/api/plataforma/prueba-administrativa', nueva).expect(200);

    const otra = await entrar(operador.correo);
    await enviar('/api/plataforma/mfa/totp/verificar', otra, {
      codigo: codigoTotp(operador.secreto, operador.paso + 1),
    }).expect(400);
  });

  it('dos verificaciones simultáneas con el mismo código: solo una completa el MFA', async function () {
    const operador = await operadorConTotp();
    const primera = await entrar(operador.correo);
    const segunda = await entrar(operador.correo);
    const codigo = codigoTotp(operador.secreto, operador.paso + 1);

    const respuestas = await Promise.all([
      enviar('/api/plataforma/mfa/totp/verificar', primera, { codigo }),
      enviar('/api/plataforma/mfa/totp/verificar', segunda, { codigo }),
    ]);

    expect(
      respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort(),
    ).toEqual([200, 400]);
  });

  it('cada código de recuperación sirve una sola vez', async function () {
    const operador = await operadorConTotp();
    const primera = await entrar(operador.correo);
    const segunda = await entrar(operador.correo);
    const codigo = operador.codigos[0].toLowerCase().replace(/-/g, ' ');

    const usado = await enviar('/api/plataforma/mfa/recuperacion', primera, { codigo }).expect(
      200,
      { mfaCompletado: true },
    );
    await enviar('/api/plataforma/mfa/recuperacion', segunda, {
      codigo: operador.codigos[0],
    }).expect(400);
    await consultar('/api/plataforma/prueba-administrativa', cookieDe(usado) as string).expect(200);
    const otroOperador = await operadorConTotp();
    await enviar('/api/plataforma/mfa/recuperacion', segunda, {
      codigo: otroOperador.codigos[0],
    }).expect(400);
    await enviar('/api/plataforma/mfa/recuperacion', segunda, {
      codigo: operador.codigos[1],
    }).expect(200);
  });

  it('regenerar códigos exige MFA completo y revoca los anteriores', async function () {
    const operador = await operadorConTotp();
    const sinMfa = await entrar(operador.correo);

    await enviar('/api/plataforma/mfa/codigos-recuperacion', sinMfa).expect(403);
    const regenerados = await enviar(
      '/api/plataforma/mfa/codigos-recuperacion',
      operador.sesion,
    ).expect(200);
    const nuevos = (regenerados.body as { codigosRecuperacion: string[] }).codigosRecuperacion;

    expect(nuevos).toHaveLength(10);
    await enviar('/api/plataforma/mfa/recuperacion', sinMfa, {
      codigo: operador.codigos[2],
    }).expect(400);
    await enviar('/api/plataforma/mfa/recuperacion', sinMfa, { codigo: nuevos[0] }).expect(200);
  });

  it('con un factor confirmado, una sesión sin MFA no puede registrar otro TOTP', async function () {
    const operador = await operadorConTotp();
    const sinMfa = await entrar(operador.correo);

    await enviar('/api/plataforma/mfa/totp', sinMfa).expect(409);
    await enviar('/api/plataforma/mfa/totp', operador.sesion).expect(409);
  });

  it('restablecer la contraseña (subir la versión) invalida también las sesiones con MFA completo', async function () {
    const operador = await operadorConTotp();

    await poolPropietario().query(
      'UPDATE operadores_plataforma SET version_credencial = version_credencial + 1 WHERE id = $1',
      [operador.id],
    );

    await consultar('/api/plataforma/prueba-administrativa', operador.sesion).expect(401);
  });

  it('la base guarda el secreto cifrado y los códigos como hash; nada sale en registros ni respuestas', async function () {
    const operador = await operadorConTotp();
    const { rows: factores } = await poolPropietario().query<{ secreto: string }>(
      'SELECT secreto_cifrado AS "secreto" FROM factores_totp_operador WHERE operador_id = $1',
      [operador.id],
    );
    const { rows: codigos } = await poolPropietario().query<{ hash: string }>(
      'SELECT codigo_hash AS "hash" FROM codigos_recuperacion_operador WHERE operador_id = $1',
      [operador.id],
    );
    const estado = await consultar('/api/plataforma/mfa', operador.sesion).expect(200);

    expect(factores[0].secreto).toMatch(/^v1\./);
    expect(factores[0].secreto).not.toContain(operador.secreto);
    expect(codigos).toHaveLength(10);
    const texto = [estado.text, ...registrado, JSON.stringify(codigos)].join('\n');
    expect(texto).not.toContain(operador.secreto);
    for (const codigo of operador.codigos) {
      expect(texto).not.toContain(codigo);
      expect(texto).not.toContain(codigo.replace(/-/g, ''));
    }
  });

  it.each([...FUNCIONES])(
    '%s es SECURITY DEFINER del rol de migraciones con search_path fijo; solo la ejecuta el rol de plataforma',
    async function (funcion) {
      const { rows } = await poolPropietario().query<{
        propietario: string;
        definidor: boolean;
        configuracion: string[];
        fuente: string;
        roles: string[];
      }>(
        `SELECT pg_get_userbyid(p.proowner)::text AS "propietario", p.prosecdef AS "definidor",
                p.proconfig AS "configuracion", p.prosrc AS "fuente",
                ARRAY(SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                      FROM aclexplode(p.proacl) a ORDER BY 1) AS "roles"
         FROM pg_proc p WHERE p.oid = $1::regprocedure`,
        [`public.${funcion}`],
      );
      const migraciones = decodeURIComponent(new URL(urlDe('DATABASE_URL_MIGRACIONES')).username);
      const plataforma = decodeURIComponent(new URL(urlDe('DATABASE_URL_PLATAFORMA')).username);

      expect(rows[0]).toMatchObject({
        propietario: migraciones,
        definidor: true,
        configuracion: ['search_path=pg_catalog, pg_temp'],
        roles: [migraciones, plataforma].sort(),
      });
      expect(rows[0].fuente).not.toMatch(/\bEXECUTE\b/i);
      expect(rows[0].fuente).not.toMatch(
        /(?<!public\.)"(sesiones_operador|operadores_plataforma|factores_totp_operador|codigos_recuperacion_operador)"/,
      );
    },
  );

  it.each([...INTERNAS])(
    'la función interna %s no es SECURITY DEFINER ni la ejecuta nadie más',
    async function (funcion) {
      const { rows } = await poolPropietario().query<{ definidor: boolean; roles: string[] }>(
        `SELECT p.prosecdef AS "definidor",
              ARRAY(SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
                    FROM aclexplode(p.proacl) a ORDER BY 1) AS "roles"
       FROM pg_proc p WHERE p.oid = $1::regprocedure`,
        [`public.${funcion}`],
      );
      const migraciones = decodeURIComponent(new URL(urlDe('DATABASE_URL_MIGRACIONES')).username);

      expect(rows[0]).toEqual({ definidor: false, roles: [migraciones] });
    },
  );

  it.each([
    ['DATABASE_URL', "SELECT * FROM public.estado_mfa_operador('x')"],
    ['DATABASE_URL_OPERADORES_ADMIN', "SELECT * FROM public.estado_mfa_operador('x')"],
    ['DATABASE_URL_PLATAFORMA', "SELECT * FROM public.sesion_operador_para_mfa('x')"],
    ['DATABASE_URL_PLATAFORMA', 'SELECT public.rotar_sesion_operador_mfa(1, NULL)'],
    ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM factores_totp_operador'],
    ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM codigos_recuperacion_operador'],
    ['DATABASE_URL_PLATAFORMA', 'UPDATE factores_totp_operador SET ultimo_paso = 0'],
    ['DATABASE_URL_PLATAFORMA', 'UPDATE codigos_recuperacion_operador SET usado_en = NULL'],
    ['DATABASE_URL_PLATAFORMA', 'UPDATE sesiones_operador SET mfa_completado_en = now()'],
    ['DATABASE_URL', 'SELECT * FROM factores_totp_operador'],
    ['DATABASE_URL', 'SELECT * FROM codigos_recuperacion_operador'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT * FROM factores_totp_operador'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT * FROM codigos_recuperacion_operador'],
  ])('con %s, "%s" falla por privilegio', async function (variable, sentencia) {
    const cliente = new pg.Client({ connectionString: urlDe(variable) });
    await cliente.connect();
    let codigo: string | undefined;
    try {
      await cliente.query('BEGIN');
      await cliente.query(sentencia);
    } catch (error) {
      codigo = (error as DatabaseError).code;
    } finally {
      await cliente.query('ROLLBACK');
      await cliente.end();
    }

    expect(codigo).toBe(PRIVILEGIO_INSUFICIENTE);
  });

  it('las funciones rechazan una sesión inexistente, cerrada o de otra versión sin cambiar nada', async function () {
    const plataforma = new pg.Client({ connectionString: urlDe('DATABASE_URL_PLATAFORMA') });
    await plataforma.connect();
    try {
      const operador = await operadorConTotp();
      await enviar('/api/plataforma/sesion/cerrar', operador.sesion).expect(204);
      const hashes = Array.from({ length: 10 }, function () {
        return sha256(randomBytes(16).toString('hex'));
      });
      for (const hash of [sha256(operador.sesion), sha256('inexistente'), 'no-hex', null]) {
        const { rows } = await plataforma.query<{ estado: number; regenerado: boolean }>(
          `SELECT (SELECT count(*)::int FROM public.estado_mfa_operador($1)) AS "estado",
                  public.regenerar_codigos_recuperacion_operador($1, $2::text[]) AS "regenerado"`,
          [hash, hashes],
        );
        expect(rows[0]).toEqual({ estado: 0, regenerado: false });
      }
    } finally {
      await plataforma.end();
    }
  });

  it.each([
    [
      'un secreto en claro',
      `INSERT INTO factores_totp_operador (operador_id, secreto_cifrado) VALUES ($1, 'JBSWY3DPEHPK3PXP')`,
    ],
    [
      'cambiar el secreto de un factor confirmado',
      `UPDATE factores_totp_operador SET secreto_cifrado = secreto_cifrado || 'A' WHERE operador_id = $1`,
    ],
    [
      'volver a pendiente un factor confirmado',
      'UPDATE factores_totp_operador SET confirmado_en = NULL, ultimo_paso = NULL WHERE operador_id = $1',
    ],
    [
      'retroceder el último paso',
      'UPDATE factores_totp_operador SET ultimo_paso = ultimo_paso - 1 WHERE operador_id = $1',
    ],
    [
      'reactivar un código revocado',
      'UPDATE codigos_recuperacion_operador SET revocado_en = NULL WHERE operador_id = $1 AND revocado_en IS NOT NULL',
    ],
    [
      'un código con hash fuera de formato',
      `INSERT INTO codigos_recuperacion_operador (operador_id, codigo_hash) VALUES ($1, 'ABCD-EFGH')`,
    ],
  ])('la base rechaza %s, aun con el rol propietario', async function (_caso, sentencia) {
    const operador = await operadorConTotp();
    await enviar('/api/plataforma/mfa/codigos-recuperacion', operador.sesion).expect(200);
    const cliente = await poolPropietario().connect();
    let codigo: string | undefined;
    try {
      await cliente.query('BEGIN');
      await cliente.query(sentencia, [operador.id]);
    } catch (error) {
      codigo = (error as DatabaseError).code;
    } finally {
      await cliente.query('ROLLBACK');
      cliente.release();
    }

    expect(['23514', '23505']).toContain(codigo);
  });
});
