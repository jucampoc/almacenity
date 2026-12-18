import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { EstadoVinculoGoogle, IngresoMfaPendiente, InicioGoogle } from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { FETCH_GOOGLE } from './../src/seguridad/google/proveedor-google.service';
import {
  MENSAJE_ENTRADA_GOOGLE_INVALIDA,
  MENSAJE_VINCULO_GOOGLE_INVALIDO,
} from './../src/seguridad/google/reglas-google';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  ACEPTACIONES_E2E,
  aceptarTextosE2e,
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  enrolarTotp,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { HOST_CENTRAL_E2E, hostDeEmpresa, ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import {
  CLIENTE_GOOGLE_PRUEBA,
  GoogleSimulado,
  SECRETO_GOOGLE_PRUEBA,
  type OpcionesAutorizacion,
} from './google-simulado';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const CLAVE = 'clave-google-e2e-1';
const RUTA = '/api/seguridad/google';
const VARIABLES: Record<string, string> = {
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  GOOGLE_CLIENTE_ID: CLIENTE_GOOGLE_PRUEBA,
  GOOGLE_CLIENTE_SECRETO: SECRETO_GOOGLE_PRUEBA,
  GOOGLE_RETORNO: `${ORIGEN_CENTRAL_E2E}${RUTA}/retorno`,
};

interface Empresa {
  id: number;
  codigo: string;
}

interface Cuenta {
  id: number;
  correo: string;
  empresa: Empresa;
}

interface Abierta extends Cuenta {
  sesion: SesionCentral;
  secreto: string | null;
  codigos: string[];
}

interface Ida {
  url: string;
  intento: string;
  cookie: string;
}

function sufijo(): string {
  return randomBytes(5).toString('hex');
}

function nuevoSub(): string {
  return `sub-${sufijo()}`;
}

function cookiesDe(respuesta: request.Response): string[] {
  return (respuesta.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

jest.setTimeout(30_000);

describe('Google en las cuentas de empresa, D109 (e2e)', function () {
  const previas: Record<string, string | undefined> = {};
  const creadas: number[] = [];
  const registros: string[] = [];
  const buzon = new BuzonLocalCorreo('test');
  const google = new GoogleSimulado();
  let app: NestExpressApplication;
  let hash: string;
  let empresa: Empresa;
  let vecina: Empresa;
  let telefonos = 0;

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `google-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de Google', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    rol: RolDeSemilla = 'encargada',
    de: Empresa = empresa,
    correo = `cuenta.${sufijo()}@prueba.co`,
  ): Promise<Cuenta> {
    telefonos += 1;
    const { id } = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta ficticia de Google',
        telefono: `3990197${String(telefonos).padStart(3, '0')}`,
        correo,
        ...(await asignacionDeRol(rol, de.id)),
        contrasenaHash: hash,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [id],
    );
    return { id, correo, empresa: de };
  }

  async function abrir(cuenta: Cuenta): Promise<Abierta> {
    const entrada = await entrarCentral(app, cuenta.empresa.codigo, cuenta.correo, CLAVE).expect(
      200,
    );
    const { mfa } = entrada.body as { mfa?: IngresoMfaPendiente };
    const enrolada = mfa ? await enrolarTotp(app, mfa.token) : null;
    return {
      ...cuenta,
      secreto: enrolada?.secreto ?? null,
      codigos:
        (enrolada?.respuesta.body as { codigosRecuperacion: string[] } | undefined)
          ?.codigosRecuperacion ?? [],
      sesion: {
        cookie: cookieDeSesionCentral(enrolada?.respuesta ?? entrada) as string,
        codigoEmpresa: cuenta.empresa.codigo,
      },
    };
  }

  async function codigoDe(cuenta: Abierta): Promise<string> {
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE mfa_totp_cuenta DISABLE TRIGGER USER;
        UPDATE mfa_totp_cuenta SET ultimo_paso = 0 WHERE usuario_id = ${cuenta.id};
        ALTER TABLE mfa_totp_cuenta ENABLE TRIGGER USER;
      END $$`);
    return codigoTotp(cuenta.secreto as string, pasoDeTiempo(Date.now()));
  }

  function idaDe(respuesta: request.Response): Ida {
    const [cookie] = cookiesDe(respuesta);
    return { ...(respuesta.body as InicioGoogle), cookie: cookie.split(';')[0] };
  }

  async function idaEntrada(de: Empresa = empresa): Promise<Ida> {
    const respuesta = await peticionCentral(app, 'post', `${RUTA}/entrada`)
      .send({ codigoEmpresa: de.codigo })
      .expect(200);
    return idaDe(respuesta);
  }

  async function pedirVinculo(cuenta: Abierta, cambios: object = {}) {
    return peticionCentral(app, 'post', `${RUTA}/vinculo`, cuenta.sesion).send({
      contrasena: CLAVE,
      ...(cuenta.secreto && {
        reautenticacion: { tipo: 'totp', codigo: await codigoDe(cuenta) },
      }),
      ...cambios,
    });
  }

  function volver(consulta: string, cookie?: string) {
    const peticion = request(app.getHttpServer())
      .get(`${RUTA}/retorno?${consulta}`)
      .set('Host', HOST_CENTRAL_E2E);
    return cookie ? peticion.set('Cookie', cookie) : peticion;
  }

  async function volverDeGoogle(ida: Ida, sub: string, opciones?: OpcionesAutorizacion) {
    const respuesta = await volver(google.autorizar(ida.url, sub, opciones), ida.cookie);
    expect(respuesta.status).toBe(303);
    expect(respuesta.headers.location).toBe(`${ORIGEN_CENTRAL_E2E}/google`);
    expect(respuesta.headers['cache-control']).toBe('no-store');
    expect(respuesta.headers['referrer-policy']).toBe('no-referrer');
    expect(cookiesDe(respuesta)).toEqual([]);
  }

  function completarEntrada(ida: Ida, de: Empresa = empresa, cookie = ida.cookie) {
    return peticionCentral(app, 'post', `${RUTA}/entrada/completar`)
      .set('Cookie', cookie)
      .send({ intento: ida.intento, codigoEmpresa: de.codigo });
  }

  function completarVinculo(cuenta: Abierta, ida: Ida) {
    return peticionCentral(app, 'post', `${RUTA}/vinculo/completar`, cuenta.sesion)
      .set('Cookie', `${cuenta.sesion.cookie}; ${ida.cookie}`)
      .send({ intento: ida.intento });
  }

  async function vincular(cuenta: Abierta, sub: string): Promise<void> {
    const pedida = await pedirVinculo(cuenta);
    expect(pedida.status).toBe(200);
    const ida = idaDe(pedida);
    await volverDeGoogle(ida, sub);
    const respuesta = await completarVinculo(cuenta, ida).expect(200);
    cuenta.sesion.cookie = cookieDeSesionCentral(respuesta) as string;
    await app.get(TareasCuentasService).esperar();
  }

  async function entrarConGoogle(
    sub: string,
    de: Empresa = empresa,
    opciones?: OpcionesAutorizacion,
  ) {
    const ida = await idaEntrada(de);
    await volverDeGoogle(ida, sub, opciones);
    return completarEntrada(ida, de);
  }

  async function vinculos(empresaId: number): Promise<{ usuario_id: number; sujeto: string }[]> {
    const { rows } = await poolPropietario().query<{ usuario_id: number; sujeto: string }>(
      'SELECT usuario_id, sujeto FROM vinculos_google_cuenta WHERE empresa_id = $1 ORDER BY id',
      [empresaId],
    );
    return rows;
  }

  async function fotoDe(empresaId: number): Promise<string> {
    const { rows } = await poolPropietario().query<{ foto: string }>(
      `SELECT jsonb_build_object(
         'usuarios', (SELECT jsonb_agg(to_jsonb(u) ORDER BY u.id) FROM usuarios u WHERE u.empresa_id = $1),
         'sesiones', (SELECT count(*) FROM sesiones_cuenta WHERE empresa_id = $1),
         'ingresos', (SELECT count(*) FROM mfa_ingresos_cuenta WHERE empresa_id = $1),
         'vinculos', (SELECT count(*) FROM vinculos_google_cuenta WHERE empresa_id = $1))::text AS foto`,
      [empresaId],
    );
    return rows[0].foto;
  }

  function esperarRechazo(respuesta: request.Response): void {
    expect(respuesta.status).toBe(401);
    expect(respuesta.body).toEqual({
      statusCode: 401,
      message: MENSAJE_ENTRADA_GOOGLE_INVALIDA,
      error: 'Unauthorized',
    });
    expect(cookiesDe(respuesta)).toEqual([]);
  }

  async function abrirApp(): Promise<NestExpressApplication> {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .overrideProvider(FETCH_GOOGLE)
      .useValue(google.buscar)
      .compile();
    const nueva = modulo.createNestApplication<NestExpressApplication>();
    function registrarLinea(...datos: unknown[]): void {
      registros.push(
        datos
          .map(function (dato) {
            return dato instanceof Error ? `${dato.message} ${dato.stack}` : JSON.stringify(dato);
          })
          .join(' '),
      );
    }
    nueva.useLogger({
      log: registrarLinea,
      error: registrarLinea,
      warn: registrarLinea,
      debug: registrarLinea,
    });
    configurarAplicacion(nueva);
    await nueva.init();
    return nueva;
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      previas[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hash = await hashearContrasenaCuenta(CLAVE);
    app = await abrirApp();
    empresa = await crearEmpresa();
    vecina = await crearEmpresa();
  });

  beforeEach(async function () {
    google.caido = false;
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(previas)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('vínculo', function () {
    it('vincula desde la cuenta autenticada, cierra las demás sesiones, avisa y permite entrar', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otraSesion = (await abrir(cuenta)).sesion;
      const anterior = { ...cuenta.sesion };
      const antes = await peticionCentral(app, 'get', RUTA, cuenta.sesion).expect(200);
      expect(antes.body).toEqual({ disponible: true, vinculadaEn: null, factores: null });
      const sub = nuevoSub();
      await vincular(cuenta, sub);

      const despues = await peticionCentral(app, 'get', RUTA, cuenta.sesion).expect(200);
      expect((despues.body as EstadoVinculoGoogle).vinculadaEn).toEqual(expect.any(String));
      expect(JSON.stringify(despues.body)).not.toContain(sub);
      for (const revocada of [anterior, otraSesion]) {
        await peticionCentral(app, 'get', '/api/seguridad/perfil', revocada).expect(401);
      }
      const avisos = mensajesPara(buzon, cuenta.correo);
      expect(avisos).toHaveLength(1);
      expect(avisos[0].asunto).toMatch(/Google/);
      expect(avisos[0].texto).not.toContain(sub);

      const entrada = await entrarConGoogle(sub);
      expect(entrada.status).toBe(200);
      expect(Object.keys(entrada.body as object).sort()).toEqual(['codigoEmpresa', 'venceEn']);
      const [sesion, cierre] = cookiesDe(entrada);
      expect(sesion).toMatch(
        new RegExp(
          `^__Host-almacenity_sesion_${empresa.codigo}=.*HttpOnly; SameSite=Lax;.*Secure$`,
        ),
      );
      expect(cierre).toMatch(/^__Host-almacenity_google_[0-9a-f]{32}=; .*Max-Age=0/);
      const perfil = await peticionCentral(app, 'get', '/api/seguridad/perfil', {
        cookie: sesion.split(';')[0],
        codigoEmpresa: empresa.codigo,
      }).expect(200);
      expect((perfil.body as { id: number }).id).toBe(cuenta.id);
      await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE).expect(200);
    });

    it('exige sesión central y reautenticación, y no pide nada a Google sin ellas', async function () {
      const cuenta = await abrir(await crearCuenta());
      const antes = await fotoDe(empresa.id);
      await peticionCentral(app, 'post', `${RUTA}/vinculo`).send({ contrasena: CLAVE }).expect(401);
      await pedirVinculo(cuenta, { contrasena: 'otra-clave' }).then(function (respuesta) {
        expect(respuesta.status).toBe(400);
        expect(cookiesDe(respuesta)).toEqual([]);
      });
      const telefono = await poolPropietario().query<{ telefono: string }>(
        'SELECT telefono FROM usuarios WHERE id = $1',
        [cuenta.id],
      );
      const heredada = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa(empresa.codigo))
        .send({ telefono: telefono.rows[0].telefono, contrasena: CLAVE })
        .expect(200);
      await request(app.getHttpServer())
        .post(`${RUTA}/vinculo`)
        .set('Host', hostDeEmpresa(empresa.codigo))
        .set('Authorization', `Bearer ${(heredada.body as { tokenAcceso: string }).tokenAcceso}`)
        .send({ contrasena: CLAVE })
        .expect(403);
      expect(await fotoDe(empresa.id)).toBe(antes);
    });

    it.each<RolDeSemilla>(['dueno', 'administrador_tienda', 'desarrollador'])(
      'la cuenta %s necesita además su factor, y un código guardado no sirve',
      async function (rol) {
        const cuenta = await abrir(await crearCuenta(rol));
        const sinFactor = await pedirVinculo(cuenta, { reautenticacion: undefined });
        expect(sinFactor.status).toBe(400);
        const conCodigo = await pedirVinculo(cuenta, {
          reautenticacion: { tipo: 'recuperacion', codigo: cuenta.codigos[0] },
        });
        expect(conCodigo.status).toBe(400);
        expect(await vinculos(empresa.id)).not.toContainEqual(
          expect.objectContaining({ usuario_id: cuenta.id }),
        );
        await vincular(cuenta, nuevoSub());
        await peticionCentral(app, 'get', '/api/seguridad/perfil', cuenta.sesion).expect(200);
      },
    );

    it('no comparte el sub dentro de la empresa y responde igual que cualquier otro fallo', async function () {
      const sub = nuevoSub();
      await vincular(await abrir(await crearCuenta()), sub);
      const otra = await abrir(await crearCuenta());
      const ocupada = idaDe(await pedirVinculo(otra));
      await volverDeGoogle(ocupada, sub);
      const conOcupada = await completarVinculo(otra, ocupada);
      const cancelada = idaDe(await pedirVinculo(otra));
      await volver(
        `error=access_denied&state=${new URL(cancelada.url).searchParams.get('state')}`,
        cancelada.cookie,
      ).expect(303);
      const conCancelada = await completarVinculo(otra, cancelada);
      expect(conOcupada.status).toBe(400);
      expect(conOcupada.body).toEqual(conCancelada.body);
      expect((conOcupada.body as { message: string }).message).toBe(
        MENSAJE_VINCULO_GOOGLE_INVALIDO,
      );
      await peticionCentral(app, 'get', '/api/seguridad/perfil', otra.sesion).expect(200);
      await vincular(otra, nuevoSub());
      expect((await pedirVinculo(otra)).status).toBe(409);
    });

    it('dos cuentas que vinculan el mismo sub a la vez: solo una lo consigue', async function () {
      const sub = nuevoSub();
      const cuentas = [await abrir(await crearCuenta()), await abrir(await crearCuenta())];
      const idas: Ida[] = [];
      for (const cuenta of cuentas) {
        const ida = idaDe(await pedirVinculo(cuenta));
        await volverDeGoogle(ida, sub);
        idas.push(ida);
      }
      const respuestas = await Promise.all(
        cuentas.map(function (cuenta, indice) {
          return completarVinculo(cuenta, idas[indice]);
        }),
      );
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 400]);
      expect(
        (await vinculos(empresa.id)).filter(function (vinculo) {
          return vinculo.sujeto === sub;
        }),
      ).toHaveLength(1);
    });

    it('la misma identidad se vincula por separado en otra empresa y cada una entra a la suya', async function () {
      const sub = nuevoSub();
      const propia = await abrir(await crearCuenta());
      const ajena = await abrir(await crearCuenta('encargada', vecina, propia.correo));
      await vincular(propia, sub);
      esperarRechazo(await entrarConGoogle(sub, vecina));
      await vincular(ajena, sub);
      for (const cuenta of [propia, ajena]) {
        const entrada = await entrarConGoogle(sub, cuenta.empresa);
        const perfil = await peticionCentral(app, 'get', '/api/seguridad/perfil', {
          cookie: cookieDeSesionCentral(entrada) as string,
          codigoEmpresa: cuenta.empresa.codigo,
        }).expect(200);
        expect((perfil.body as { id: number }).id).toBe(cuenta.id);
      }
    });

    it('no se completa desde otra cuenta, otro navegador ni después de cambiar la credencial, y no se repite', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta());
      const ida = idaDe(await pedirVinculo(cuenta));
      await volverDeGoogle(ida, nuevoSub());
      expect((await completarVinculo(otra, ida)).status).toBe(400);
      expect((await completarVinculo(cuenta, { ...ida, cookie: 'x=1' })).status).toBe(400);
      const completada = await completarVinculo(cuenta, ida).expect(200);
      cuenta.sesion.cookie = cookieDeSesionCentral(completada) as string;
      expect((await completarVinculo(cuenta, ida)).status).toBe(400);

      const vieja = idaDe(await pedirVinculo(otra));
      await volverDeGoogle(vieja, nuevoSub());
      await poolPropietario().query(
        'UPDATE usuarios SET version_credencial = version_credencial + 1 WHERE id = $1',
        [otra.id],
      );
      const renovada = await abrir(otra);
      expect((await completarVinculo(renovada, vieja)).status).toBe(400);
    });

    it('un intento de vínculo no sirve para entrar, ni uno de entrada para vincular', async function () {
      const cuenta = await abrir(await crearCuenta());
      const sub = nuevoSub();
      await vincular(cuenta, sub);
      const otra = await abrir(await crearCuenta());
      const deVinculo = idaDe(await pedirVinculo(otra));
      await volverDeGoogle(deVinculo, sub);
      esperarRechazo(await completarEntrada(deVinculo));
      const deEntrada = await idaEntrada();
      await volverDeGoogle(deEntrada, nuevoSub());
      expect((await completarVinculo(otra, deEntrada)).status).toBe(400);
    });
  });

  describe('entrada', function () {
    it('rechaza igual un sub desconocido, la coincidencia de correo, la cuenta inactiva, el correo sin verificar, otra empresa y la cancelación', async function () {
      const sinVinculo = await crearCuenta();
      const inactiva = await abrir(await crearCuenta());
      const sinVerificar = await abrir(await crearCuenta());
      const vinculada = await abrir(await crearCuenta());
      const subs = { inactiva: nuevoSub(), sinVerificar: nuevoSub(), vinculada: nuevoSub() };
      await vincular(inactiva, subs.inactiva);
      await vincular(sinVerificar, subs.sinVerificar);
      await vincular(vinculada, subs.vinculada);
      await poolPropietario().query('UPDATE usuarios SET activo = false WHERE id = $1', [
        inactiva.id,
      ]);
      await poolPropietario().query(
        'UPDATE usuarios SET correo_verificado_en = NULL WHERE id = $1',
        [sinVerificar.id],
      );
      const antes = [await fotoDe(empresa.id), await fotoDe(vecina.id)];

      esperarRechazo(await entrarConGoogle(nuevoSub()));
      esperarRechazo(
        await entrarConGoogle(nuevoSub(), empresa, {
          declaraciones: { email: sinVinculo.correo, email_verified: true },
        }),
      );
      esperarRechazo(await entrarConGoogle(subs.inactiva));
      esperarRechazo(await entrarConGoogle(subs.sinVerificar));
      esperarRechazo(await entrarConGoogle(subs.vinculada, vecina));
      const cruzada = await idaEntrada();
      await volverDeGoogle(cruzada, subs.vinculada);
      esperarRechazo(await completarEntrada(cruzada, vecina));
      const cancelada = await idaEntrada();
      const estado = new URL(cancelada.url).searchParams.get('state');
      await volver(`error=access_denied&state=${estado}`, cancelada.cookie).expect(303);
      esperarRechazo(await completarEntrada(cancelada));
      esperarRechazo(await completarEntrada(await idaEntrada()));
      const desconocida = await peticionCentral(app, 'post', `${RUTA}/entrada`).send({
        codigoEmpresa: 'no-existe-nunca',
      });
      esperarRechazo(desconocida);
      expect([await fotoDe(empresa.id), await fotoDe(vecina.id)]).toEqual(antes);
    });

    it('no deja entrar a una empresa suspendida, ni antes ni después de ir a Google', async function () {
      const suspendida = await crearEmpresa();
      const cuenta = await abrir(await crearCuenta('encargada', suspendida));
      const sub = nuevoSub();
      await vincular(cuenta, sub);
      const ida = await idaEntrada(suspendida);
      await volverDeGoogle(ida, sub);
      await poolPropietario().query(
        `UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
         WHERE id = $1`,
        [suspendida.id],
      );
      esperarRechazo(await completarEntrada(ida, suspendida));
      esperarRechazo(
        await peticionCentral(app, 'post', `${RUTA}/entrada`).send({
          codigoEmpresa: suspendida.codigo,
        }),
      );
    });

    it.each<RolDeSemilla>(['dueno', 'administrador_tienda', 'desarrollador'])(
      'la cuenta %s no recibe sesión ni cookie hasta completar el MFA',
      async function (rol) {
        const cuenta = await abrir(await crearCuenta(rol));
        const sub = nuevoSub();
        await vincular(cuenta, sub);
        const contar = async function () {
          const { rows } = await poolPropietario().query<{ total: number }>(
            'SELECT count(*)::int AS total FROM sesiones_cuenta WHERE usuario_id = $1',
            [cuenta.id],
          );
          return rows[0].total;
        };
        const antes = await contar();
        const entrada = await entrarConGoogle(sub);
        expect(entrada.status).toBe(200);
        const { mfa, ...resto } = entrada.body as { mfa: IngresoMfaPendiente };
        expect(resto).toEqual({ codigoEmpresa: empresa.codigo });
        expect(mfa.requiere).toBe('verificacion');
        expect(cookieDeSesionCentral(entrada)).toBeNull();
        expect(JSON.stringify(cookiesDe(entrada))).not.toContain('almacenity_sesion');
        expect(await contar()).toBe(antes);
        await peticionCentral(app, 'get', '/api/seguridad/perfil')
          .set(ENCABEZADO_MFA, mfa.token)
          .expect(401);
        const completa = await peticionCentral(
          app,
          'post',
          '/api/seguridad/mfa/ingreso/totp/verificar',
        )
          .set(ENCABEZADO_MFA, mfa.token)
          .send({ codigo: await codigoDe(cuenta) })
          .expect(200);
        await peticionCentral(app, 'get', '/api/seguridad/perfil', {
          cookie: cookieDeSesionCentral(completa) as string,
          codigoEmpresa: empresa.codigo,
        }).expect(200);
        expect(await contar()).toBe(antes + 1);
      },
    );

    it.each<[string, OpcionesAutorizacion]>([
      ['firma ajena', { claveAjena: true }],
      ['iss', { declaraciones: { iss: 'https://otro.prueba' } }],
      ['aud', { declaraciones: { aud: 'otro.apps.googleusercontent.com' } }],
      ['exp', { declaraciones: { iat: 1_700_000_000, exp: 1_700_000_100 } }],
      ['nonce', { declaraciones: { nonce: 'otro' } }],
    ])(
      'rechaza un token con %s incorrecto aunque el sub esté vinculado',
      async function (_caso, opciones) {
        const cuenta = await abrir(await crearCuenta());
        const sub = nuevoSub();
        await vincular(cuenta, sub);
        esperarRechazo(await entrarConGoogle(sub, empresa, opciones));
        expect((await entrarConGoogle(sub)).status).toBe(200);
      },
    );

    it('el state se usa una vez, solo en el navegador que empezó y solo con su cookie', async function () {
      const cuenta = await abrir(await crearCuenta());
      const sub = nuevoSub();
      await vincular(cuenta, sub);
      const victima = await idaEntrada();
      const atacante = await idaEntrada();
      const consulta = google.autorizar(atacante.url, sub);
      const canjes = google.canjes;
      await volver(consulta).expect(303);
      await volver(consulta, victima.cookie).expect(303);
      await volver(consulta.replace(/state=[^&]+/, 'state=otro'), atacante.cookie).expect(303);
      await volver('', atacante.cookie).expect(303);
      expect(google.canjes).toBe(canjes);
      esperarRechazo(await completarEntrada(victima));

      await volver(consulta, atacante.cookie).expect(303);
      expect(google.canjes).toBe(canjes + 1);
      await volver(google.autorizar(atacante.url, sub), atacante.cookie).expect(303);
      expect(google.canjes).toBe(canjes + 1);
      esperarRechazo(await completarEntrada(atacante, empresa, victima.cookie));
      expect((await completarEntrada(atacante)).status).toBe(200);
      esperarRechazo(await completarEntrada(atacante));
    });

    it('un intento vencido no sirve y el siguiente lo borra', async function () {
      const cuenta = await abrir(await crearCuenta());
      const sub = nuevoSub();
      await vincular(cuenta, sub);
      const ida = await idaEntrada();
      await volverDeGoogle(ida, sub);
      await poolPropietario().query(`
        DO $$ BEGIN
          ALTER TABLE intentos_google_cuenta DISABLE TRIGGER USER;
          UPDATE intentos_google_cuenta SET creado_en = creado_en - interval '11 minutes',
            vence_en = vence_en - interval '11 minutes' WHERE empresa_id = ${empresa.id};
          ALTER TABLE intentos_google_cuenta ENABLE TRIGGER USER;
        END $$`);
      esperarRechazo(await completarEntrada(ida));
      await idaEntrada();
      const { rows } = await poolPropietario().query(
        'SELECT sujeto FROM intentos_google_cuenta WHERE empresa_id = $1',
        [empresa.id],
      );
      expect(rows).toEqual([{ sujeto: null }]);
    });

    it('pide las aceptaciones vigentes antes de la sesión y las guarda con el mismo intento', async function () {
      const cuenta = await abrir(await crearCuenta());
      const sub = nuevoSub();
      await vincular(cuenta, sub);
      await poolPropietario().query(`
        DO $$ BEGIN
          ALTER TABLE aceptaciones_cuenta DISABLE TRIGGER USER;
          DELETE FROM aceptaciones_cuenta WHERE usuario_id = ${cuenta.id};
          ALTER TABLE aceptaciones_cuenta ENABLE TRIGGER USER;
        END $$`);
      const ida = await idaEntrada();
      await volverDeGoogle(ida, sub);
      const falta = await completarEntrada(ida).expect(409);
      expect((falta.body as { codigo: string }).codigo).toBe('aceptaciones_pendientes');
      expect(cookiesDe(falta)).toEqual([]);
      const aceptada = await peticionCentral(app, 'post', `${RUTA}/entrada/completar`)
        .set('Cookie', ida.cookie)
        .send({
          intento: ida.intento,
          codigoEmpresa: empresa.codigo,
          aceptaciones: ACEPTACIONES_E2E,
        });
      expect(aceptada.status).toBe(200);
      expect(cookieDeSesionCentral(aceptada)).not.toBeNull();
    });

    it('respeta el máximo de cinco sesiones y el bloqueo por fallos de contraseña', async function () {
      const cuenta = await crearCuenta();
      await aceptarTextosE2e(cuenta.id);
      const abierta = await abrir(cuenta);
      const sub = nuevoSub();
      await vincular(abierta, sub);
      for (let numero = 0; numero < 4; numero += 1) {
        expect((await entrarConGoogle(sub)).status).toBe(200);
      }
      const sexta = await entrarConGoogle(sub);
      expect(sexta.status).toBe(409);
      expect(cookiesDe(sexta)).toEqual([]);
      await peticionCentral(
        app,
        'post',
        '/api/seguridad/sesiones/cerrar-otras',
        abierta.sesion,
      ).expect(200);
      await poolPropietario().query('DELETE FROM limites_plataforma');
      const estados: number[] = [];
      for (let numero = 0; numero < 6; numero += 1) {
        estados.push(
          (await entrarCentral(app, empresa.codigo, cuenta.correo, 'otra-clave')).status,
        );
      }
      expect(estados).toContain(429);
      const bloqueada = await entrarConGoogle(sub);
      expect(bloqueada.status).toBe(429);
      expect(cookiesDe(bloqueada)).toEqual([]);
    });

    it('solo funciona en el origen central', async function () {
      const datos = { codigoEmpresa: empresa.codigo };
      await request(app.getHttpServer())
        .post(`${RUTA}/entrada`)
        .set('Host', hostDeEmpresa(empresa.codigo))
        .set('Origin', ORIGEN_CENTRAL_E2E)
        .send(datos)
        .expect(404);
      await request(app.getHttpServer())
        .post(`${RUTA}/entrada`)
        .set('Host', HOST_CENTRAL_E2E)
        .set('Origin', 'https://otro.prueba')
        .send(datos)
        .expect(403);
      await request(app.getHttpServer())
        .get(`${RUTA}/retorno?state=x&code=y`)
        .set('Host', hostDeEmpresa(empresa.codigo))
        .expect(404);
    });
  });

  it('sin configuración o con una inválida, Google queda cerrado y la contraseña sigue funcionando', async function () {
    const cuenta = await crearCuenta();
    for (const retorno of ['', 'https://otro.prueba/retorno']) {
      process.env.GOOGLE_RETORNO = retorno;
      const cerrada = await abrirApp();
      try {
        const disponibilidad = await peticionCentral(cerrada, 'get', `${RUTA}/disponibilidad`);
        expect(disponibilidad.body).toEqual({ disponible: false });
        await peticionCentral(cerrada, 'post', `${RUTA}/entrada`)
          .send({ codigoEmpresa: empresa.codigo })
          .expect(503);
        const entrada = await entrarCentral(cerrada, empresa.codigo, cuenta.correo, CLAVE).expect(
          200,
        );
        await peticionCentral(cerrada, 'post', `${RUTA}/vinculo`, {
          cookie: cookieDeSesionCentral(entrada) as string,
          codigoEmpresa: empresa.codigo,
        })
          .send({ contrasena: CLAVE })
          .expect(503);
      } finally {
        await cerrada.close();
      }
    }
    process.env.GOOGLE_RETORNO = VARIABLES.GOOGLE_RETORNO;
    const abierta = await peticionCentral(app, 'get', `${RUTA}/disponibilidad`).expect(200);
    expect(abierta.body).toEqual({ disponible: true });
  });

  it('la base no deja cambiar un vínculo, repetirlo ni reabrir un intento', async function () {
    const cuenta = await abrir(await crearCuenta());
    const otra = await crearCuenta();
    const sub = nuevoSub();
    await vincular(cuenta, sub);
    for (const sentencia of [
      `UPDATE vinculos_google_cuenta SET usuario_id = ${otra.id} WHERE sujeto = '${sub}'`,
      `UPDATE vinculos_google_cuenta SET sujeto = 'otro' WHERE sujeto = '${sub}'`,
      `INSERT INTO vinculos_google_cuenta (empresa_id, usuario_id, sujeto) VALUES (${empresa.id}, ${otra.id}, '${sub}')`,
      `INSERT INTO vinculos_google_cuenta (empresa_id, usuario_id, sujeto) VALUES (${empresa.id}, ${cuenta.id}, 'otro')`,
      `UPDATE intentos_google_cuenta SET completado_en = NULL WHERE usuario_id = ${cuenta.id}`,
      `UPDATE intentos_google_cuenta SET recibido_en = NULL WHERE usuario_id = ${cuenta.id}`,
    ]) {
      await expect(poolPropietario().query(sentencia)).rejects.toMatchObject({
        code: expect.stringMatching(/^235(05|14)$/) as string,
      });
    }
  });

  it('no guarda ni registra códigos, tokens, secretos, state ni el correo de Google', async function () {
    const { rows } = await poolPropietario().query<{ texto: string }>(
      `SELECT (SELECT coalesce(string_agg(to_jsonb(i)::text, ' '), '') FROM intentos_google_cuenta i)
         || (SELECT coalesce(string_agg(to_jsonb(v)::text, ' '), '') FROM vinculos_google_cuenta v) AS texto`,
    );
    const salida = `${registros.join('\n')}\n${rows[0].texto}`;
    expect(google.tokensEmitidos.length).toBeGreaterThan(10);
    for (const secreto of [
      ...google.tokensEmitidos,
      SECRETO_GOOGLE_PRUEBA,
      'codigo-',
      '@google.prueba',
    ]) {
      expect(salida).not.toContain(secreto);
    }
    expect(registros.join('\n')).not.toMatch(/sub-[0-9a-f]{10}/);
  });
});
