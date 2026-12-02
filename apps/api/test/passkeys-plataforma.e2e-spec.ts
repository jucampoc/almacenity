import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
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
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesMemoria } from './../src/plataforma/limites/almacen-limites-memoria';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso con passkey e2e';
const PRIVILEGIO_INSUFICIENTE = '42501';
const FUNCIONES = [
  'crear_desafio_webauthn_operador(text, text, text)',
  'passkeys_operador_sesion(text)',
  'registrar_passkey_operador(text, text, text, text, bytea, bigint, text[], text[])',
  'verificar_passkey_operador(text, text, text, text, bigint)',
];
const INTERNAS = [
  'operador_tiene_factor(integer)',
  'consumir_desafio_webauthn_operador(integer, text, text)',
];

@ControladorPlataforma()
@CuentaPropiaPlataforma()
@Controller('plataforma/prueba-passkeys')
class PruebaPasskeysController {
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

function cookieDe(respuesta: request.Response): string | null {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  });
  return linea ? linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0] : null;
}

describe('MFA de operadores con passkeys (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  const limites = new AlmacenLimitesMemoria();
  const rpId = new URL(ORIGEN_PLATAFORMA_E2E).hostname;

  async function crearOperador(): Promise<{ id: number; correo: string }> {
    const correo = `passkey.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
       VALUES ('Operador passkey', $1, $2, now(), now()) RETURNING id`,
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

  async function opciones(ruta: string, sesion: string): Promise<OpcionesDesafio> {
    const respuesta = await enviar(`/api/plataforma/mfa/passkeys/${ruta}`, sesion).expect(200);
    expect(respuesta.headers['cache-control']).toBe('no-store');
    return respuesta.body as OpcionesDesafio;
  }

  async function operadorConPasskey(): Promise<{
    id: number;
    correo: string;
    autenticador: AutenticadorWebauthn;
    sesion: string;
    codigos: string[];
  }> {
    const operador = await crearOperador();
    const inicial = await entrar(operador.correo);
    const autenticador = new AutenticadorWebauthn(ORIGEN_PLATAFORMA_E2E, rpId);
    const desafio = await opciones('opciones-registro', inicial);
    const registro = await enviar('/api/plataforma/mfa/passkeys/registro', inicial, {
      respuesta: autenticador.registro(desafio),
    }).expect(200);
    return {
      ...operador,
      autenticador,
      sesion: cookieDe(registro) as string,
      codigos: (registro.body as { codigosRecuperacion: string[] }).codigosRecuperacion,
    };
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [PruebaPasskeysController],
    })
      .overrideProvider(ALMACEN_LIMITES_PLATAFORMA)
      .useValue(limites)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    await app.close();
  });

  it('el primer factor puede ser una passkey: entrega códigos y rota la sesión', async function () {
    const operador = await crearOperador();
    const inicial = await entrar(operador.correo);
    const autenticador = new AutenticadorWebauthn(ORIGEN_PLATAFORMA_E2E, rpId);

    const desafio = await enviar('/api/plataforma/mfa/passkeys/opciones-registro', inicial).expect(
      200,
    );
    const cuerpo = desafio.body as {
      challenge: string;
      rp: { id: string };
      authenticatorSelection: { userVerification: string };
      attestation: string;
      user: { name: string };
    };
    expect(cuerpo.rp.id).toBe(rpId);
    expect(cuerpo.authenticatorSelection.userVerification).toBe('required');
    expect(cuerpo.attestation).toBe('none');
    expect(cuerpo.user.name).toBe(operador.correo);

    const registro = await enviar('/api/plataforma/mfa/passkeys/registro', inicial, {
      respuesta: autenticador.registro(cuerpo),
    }).expect(200);
    const nueva = cookieDe(registro) as string;
    const codigos = (registro.body as { codigosRecuperacion: string[] }).codigosRecuperacion;

    expect(registro.body).toMatchObject({ mfaCompletado: true });
    expect(codigos).toHaveLength(10);
    expect(nueva).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await consultar('/api/plataforma/prueba-passkeys', inicial).expect(401);
    await consultar('/api/plataforma/prueba-passkeys', nueva).expect(200, { ok: true });
    await consultar('/api/plataforma/mfa', nueva).expect(200, {
      mfaCompletado: true,
      totp: 'sin_registrar',
      codigosRecuperacionDisponibles: 10,
      passkeys: 1,
    });
    const { rows } = await poolPropietario().query<{ credencial: string; contador: string }>(
      `SELECT credencial_id AS "credencial", contador::text AS "contador"
       FROM passkeys_operador WHERE operador_id = $1`,
      [operador.id],
    );
    expect(rows).toEqual([{ credencial: autenticador.id, contador: '0' }]);
  });

  it('la passkey completa el MFA de una sesión nueva y el desafío sirve una sola vez', async function () {
    const operador = await operadorConPasskey();
    const sesion = await entrar(operador.correo);
    await consultar('/api/plataforma/prueba-passkeys', sesion).expect(403);

    const desafio = await opciones('opciones-verificacion', sesion);
    expect(desafio.allowCredentials).toEqual([
      expect.objectContaining({ id: operador.autenticador.id }),
    ]);
    const firmada = operador.autenticador.autenticacion(desafio);
    const verificacion = await enviar('/api/plataforma/mfa/passkeys/verificacion', sesion, {
      respuesta: firmada,
    }).expect(200, { mfaCompletado: true });
    const nueva = cookieDe(verificacion) as string;
    await consultar('/api/plataforma/prueba-passkeys', sesion).expect(401);
    await consultar('/api/plataforma/prueba-passkeys', nueva).expect(200);

    const otra = await entrar(operador.correo);
    await opciones('opciones-verificacion', otra);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', otra, { respuesta: firmada }).expect(
      400,
    );
    await consultar('/api/plataforma/prueba-passkeys', otra).expect(403);
  });

  it('rechaza otro origen, otro rpId o sin verificación de usuario sin consumir el desafío', async function () {
    const operador = await operadorConPasskey();
    const sesion = await entrar(operador.correo);
    const desafio = await opciones('opciones-verificacion', sesion);
    const ruta = '/api/plataforma/mfa/passkeys/verificacion';

    for (const ajustes of [
      { origen: 'https://otra.almacenity.prueba', contador: 1 },
      { rpId: 'otra.almacenity.prueba', contador: 1 },
      { verificacionUsuario: false, contador: 1 },
      { desafio: Buffer.from('otro desafío').toString('base64url'), contador: 1 },
    ]) {
      await enviar(ruta, sesion, {
        respuesta: operador.autenticador.autenticacion(desafio, ajustes),
      }).expect(400);
      await limites.borrar(`plataforma:operador:${operador.id}`);
    }
    await enviar(ruta, sesion, {
      respuesta: operador.autenticador.autenticacion(desafio),
    }).expect(200);
  });

  it('un desafío de otra sesión o vencido no sirve', async function () {
    const operador = await operadorConPasskey();
    const primera = await entrar(operador.correo);
    const segunda = await entrar(operador.correo);
    const desafio = await opciones('opciones-verificacion', primera);
    await opciones('opciones-verificacion', segunda);

    await enviar('/api/plataforma/mfa/passkeys/verificacion', segunda, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 1 }),
    }).expect(400);

    await poolPropietario().query(
      `UPDATE desafios_webauthn_operador d SET vence_en = now() - interval '1 second'
       FROM sesiones_operador s WHERE s.id = d.sesion_id AND s.operador_id = $1`,
      [operador.id],
    );
    await enviar('/api/plataforma/mfa/passkeys/verificacion', primera, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 1 }),
    }).expect(400);
  });

  it('rechaza un contador que no avanza (posible clon)', async function () {
    const operador = await operadorConPasskey();
    const primera = await entrar(operador.correo);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', primera, {
      respuesta: operador.autenticador.autenticacion(
        await opciones('opciones-verificacion', primera),
        { contador: 5 },
      ),
    }).expect(200);

    const segunda = await entrar(operador.correo);
    const desafio = await opciones('opciones-verificacion', segunda);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', segunda, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 5 }),
    }).expect(400);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', segunda, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 3 }),
    }).expect(400);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', segunda, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 6 }),
    }).expect(200);
    const { rows } = await poolPropietario().query<{ contador: string }>(
      'SELECT contador::text AS "contador" FROM passkeys_operador WHERE operador_id = $1',
      [operador.id],
    );
    expect(rows).toEqual([{ contador: '6' }]);
  });

  it('con TOTP confirmado y MFA completo se agrega una passkey sin rotar; luego sirven ambos factores', async function () {
    const operador = await crearOperador();
    const inicial = await entrar(operador.correo);
    const registroTotp = await enviar('/api/plataforma/mfa/totp', inicial).expect(200);
    const secreto = (registroTotp.body as { secreto: string }).secreto;
    const paso = pasoDeTiempo(Date.now());
    const confirmacion = await enviar('/api/plataforma/mfa/totp/confirmar', inicial, {
      codigo: codigoTotp(secreto, paso),
    }).expect(200);
    const completa = cookieDe(confirmacion) as string;

    const pendiente = await entrar(operador.correo);
    await enviar('/api/plataforma/mfa/passkeys/opciones-registro', pendiente).expect(409);
    await enviar('/api/plataforma/mfa/passkeys/opciones-verificacion', pendiente).expect(409);

    const autenticador = new AutenticadorWebauthn(ORIGEN_PLATAFORMA_E2E, rpId);
    const agregada = await enviar('/api/plataforma/mfa/passkeys/registro', completa, {
      respuesta: autenticador.registro(await opciones('opciones-registro', completa)),
    }).expect(200, { mfaCompletado: true, codigosRecuperacion: null });
    expect(cookieDe(agregada)).toBeNull();
    await consultar('/api/plataforma/prueba-passkeys', completa).expect(200);
    await enviar('/api/plataforma/mfa/passkeys/opciones-verificacion', completa).expect(409);

    const conPasskey = await entrar(operador.correo);
    const verificada = await enviar('/api/plataforma/mfa/passkeys/verificacion', conPasskey, {
      respuesta: autenticador.autenticacion(await opciones('opciones-verificacion', conPasskey)),
    }).expect(200);
    await consultar('/api/plataforma/prueba-passkeys', cookieDe(verificada) as string).expect(200);

    const conTotp = await entrar(operador.correo);
    const totp = await enviar('/api/plataforma/mfa/totp/verificar', conTotp, {
      codigo: codigoTotp(secreto, paso + 1),
    }).expect(200);
    await consultar('/api/plataforma/prueba-passkeys', cookieDe(totp) as string).expect(200);

    const segunda = new AutenticadorWebauthn(ORIGEN_PLATAFORMA_E2E, rpId);
    const desafioDuplicado = await opciones('opciones-registro', completa);
    expect(desafioDuplicado.excludeCredentials).toEqual([
      expect.objectContaining({ id: autenticador.id }),
    ]);
    await enviar('/api/plataforma/mfa/passkeys/registro', completa, {
      respuesta: segunda.registro(desafioDuplicado),
    }).expect(200);
    await consultar('/api/plataforma/mfa', completa).expect(200, {
      mfaCompletado: true,
      totp: 'confirmado',
      codigosRecuperacionDisponibles: 10,
      passkeys: 2,
    });
  });

  it('una passkey ya registrada no se puede registrar dos veces ni en otro operador', async function () {
    const operador = await operadorConPasskey();
    const otro = await crearOperador();
    const sesionOtro = await entrar(otro.correo);
    await enviar('/api/plataforma/mfa/passkeys/registro', sesionOtro, {
      respuesta: operador.autenticador.registro(await opciones('opciones-registro', sesionOtro)),
    }).expect(400);
    await enviar('/api/plataforma/mfa/passkeys/registro', operador.sesion, {
      respuesta: operador.autenticador.registro(
        await opciones('opciones-registro', operador.sesion),
      ),
    }).expect(400);
  });

  it('la passkey de otro operador no completa el MFA', async function () {
    const operador = await operadorConPasskey();
    const otro = await operadorConPasskey();
    const sesion = await entrar(otro.correo);
    const desafio = await opciones('opciones-verificacion', sesion);
    await enviar('/api/plataforma/mfa/passkeys/verificacion', sesion, {
      respuesta: operador.autenticador.autenticacion(desafio, { contador: 1 }),
    }).expect(400);
  });

  it('rechaza cuerpos sin respuesta y peticiones sin origen permitido', async function () {
    const sesion = await entrar((await crearOperador()).correo);
    await enviar('/api/plataforma/mfa/passkeys/registro', sesion, {}).expect(400);
    await enviar('/api/plataforma/mfa/passkeys/registro', sesion, { respuesta: 'x' }).expect(400);
    await request(app.getHttpServer())
      .post('/api/plataforma/mfa/passkeys/opciones-registro')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', 'https://otra.almacenity.prueba')
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .expect(403);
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
        /(?<!public\.)"(sesiones_operador|operadores_plataforma|passkeys_operador|desafios_webauthn_operador|codigos_recuperacion_operador)"/,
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
    ['DATABASE_URL', "SELECT * FROM public.passkeys_operador_sesion('x')"],
    ['DATABASE_URL_OPERADORES_ADMIN', "SELECT * FROM public.passkeys_operador_sesion('x')"],
    ['DATABASE_URL_PLATAFORMA', 'SELECT public.operador_tiene_factor(1)'],
    [
      'DATABASE_URL_PLATAFORMA',
      "SELECT public.consumir_desafio_webauthn_operador(1, 'registro', 'x')",
    ],
    ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM passkeys_operador'],
    ['DATABASE_URL_PLATAFORMA', 'SELECT * FROM desafios_webauthn_operador'],
    ['DATABASE_URL_PLATAFORMA', 'UPDATE passkeys_operador SET contador = 0'],
    ['DATABASE_URL_PLATAFORMA', 'DELETE FROM desafios_webauthn_operador'],
    ['DATABASE_URL', 'SELECT * FROM passkeys_operador'],
    ['DATABASE_URL', 'SELECT * FROM desafios_webauthn_operador'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT * FROM passkeys_operador'],
    ['DATABASE_URL_OPERADORES_ADMIN', 'SELECT * FROM desafios_webauthn_operador'],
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

  it('la base no deja cambiar la credencial ni retroceder el contador', async function () {
    const operador = await operadorConPasskey();
    for (const sentencia of [
      "UPDATE passkeys_operador SET credencial_id = 'AAAAAAAAAAAAAAAAAAAAAA' WHERE operador_id = $1",
      "UPDATE passkeys_operador SET clave_publica = '\\x00112233445566778899aabbccddeeff' WHERE operador_id = $1",
      'UPDATE passkeys_operador SET contador = contador - 1 WHERE operador_id = $1',
    ]) {
      await expect(poolPropietario().query(sentencia, [operador.id])).rejects.toBeDefined();
    }
  });
});
