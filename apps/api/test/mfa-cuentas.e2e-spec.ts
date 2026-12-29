import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { IngresoMfaPendiente, Reautenticacion, RespuestaAccesoMfa } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { LimitesCuentasService } from './../src/seguridad/limites-cuentas/limites-cuentas.service';
import { intentoMfa } from './../src/seguridad/mfa/reglas-mfa';
import { PREFIJO_COOKIE_SEGURA } from './../src/seguridad/sesiones/reglas-sesiones';
import { SesionesCuentaService } from './../src/seguridad/sesiones/sesiones-cuenta.service';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  ACEPTACIONES_E2E,
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  entrarCentral,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { DOMINIO_E2E, HOST_CENTRAL_E2E, hostDeEmpresa, ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990144';
const CLAVE = 'clave-mfa-e2e-1';
const MFA = '/api/seguridad/mfa';
const INGRESO = `${MFA}/ingreso`;
const PERFIL = '/api/seguridad/perfil';

type Rol = 'dueno' | 'desarrollador' | 'administrador_tienda' | 'encargada';

interface Cuenta {
  id: number;
  correo: string;
  empresa: Empresa;
}

interface Empresa {
  id: number;
  codigo: string;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

describe('MFA de cuentas empresariales (e2e)', function () {
  let app: NestExpressApplication;
  let hashArgon: string;
  let telefonos = 0;
  let a: Empresa;
  let b: Empresa;
  const creadas: number[] = [];

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `mfa-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa MFA', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(empresa: Empresa, rol: Rol): Promise<Cuenta> {
    telefonos += 1;
    const correo = `mfa.${sufijo()}@prueba.co`;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: `Cuenta ${rol}`,
        telefono: `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`,
        correo,
        ...(await asignacionDeRol(rol, empresa.id)),
        contrasenaHash: hashArgon,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [usuario.id],
    );
    return { id: usuario.id, correo, empresa };
  }

  function entrar(cuenta: Cuenta, contrasena = CLAVE) {
    return entrarCentral(app, cuenta.empresa.codigo, cuenta.correo, contrasena);
  }

  async function pendienteDe(cuenta: Cuenta): Promise<IngresoMfaPendiente> {
    const respuesta = await entrar(cuenta).expect(200);
    expect(respuesta.headers['set-cookie']).toBeUndefined();
    return (respuesta.body as { mfa: IngresoMfaPendiente }).mfa;
  }

  function ingreso(metodo: 'get' | 'post', ruta: string, token: string) {
    return peticionCentral(app, metodo, `${INGRESO}${ruta}`).set(ENCABEZADO_MFA, token);
  }

  function completar(ruta: string, token: string, cuerpo: object) {
    return ingreso('post', ruta, token).send({ ...cuerpo, aceptaciones: ACEPTACIONES_E2E });
  }

  function sesionDe(respuesta: request.Response, cuenta: Cuenta): SesionCentral {
    const cookie = cookieDeSesionCentral(respuesta);
    expect(cookie).not.toBeNull();
    return { cookie: cookie as string, codigoEmpresa: cuenta.empresa.codigo };
  }

  function perfil(sesion: SesionCentral) {
    return peticionCentral(app, 'get', PERFIL, sesion);
  }

  function gestionar(sesion: SesionCentral, ruta: string, cuerpo: object = {}) {
    return peticionCentral(app, 'post', `${MFA}${ruta}`, sesion).send(cuerpo);
  }

  function conCodigo(codigo: string): { reautenticacion: Reautenticacion } {
    return { reautenticacion: { tipo: 'recuperacion', codigo } };
  }

  async function enrolarTotp(cuenta: Cuenta) {
    const { token } = await pendienteDe(cuenta);
    const registro = await ingreso('post', '/totp', token).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    const paso = pasoDeTiempo(Date.now());
    const confirmada = await completar('/totp/confirmar', token, {
      codigo: codigoTotp(secreto, paso),
    }).expect(200);
    return {
      token,
      secreto,
      paso,
      codigos: (confirmada.body as RespuestaAccesoMfa).codigosRecuperacion ?? [],
      sesion: sesionDe(confirmada, cuenta),
    };
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    hashArgon = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    a = await crearEmpresa();
    b = await crearEmpresa();
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  it.each([HOST_CENTRAL_E2E, hostDeEmpresa('principal')])(
    'no acepta el inicio telefónico retirado en %s',
    async function (host) {
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', host)
        .send({ telefono: '3990062001', contrasena: 'clave-cualquiera' })
        .expect(404);
    },
  );

  describe('quién debe usar MFA', function () {
    it.each(['dueno', 'desarrollador', 'administrador_tienda'] as const)(
      'la contraseña de %s no abre sesión: solo un ingreso limitado al enrolamiento',
      async function (rol) {
        const cuenta = await crearCuenta(a, rol);
        const respuesta = await entrar(cuenta).expect(200);
        expect(respuesta.headers['set-cookie']).toBeUndefined();
        expect(Object.keys(respuesta.body as object).sort()).toEqual(['codigoEmpresa', 'mfa']);
        const pendiente = (respuesta.body as { mfa: IngresoMfaPendiente }).mfa;
        expect(pendiente.requiere).toBe('enrolamiento');
        await peticionCentral(app, 'get', PERFIL)
          .set('X-Almacenity-Empresa', a.codigo)
          .set(ENCABEZADO_MFA, pendiente.token)
          .expect(401);
        const estado = await ingreso('get', '', pendiente.token).expect(200);
        expect(estado.body).toMatchObject({
          requiere: 'enrolamiento',
          passkeys: 0,
          totp: false,
          codigosRecuperacion: 0,
        });
      },
    );

    it('una cuenta sin ámbito administrativo entra sin MFA y no puede gestionarlo', async function () {
      const cuenta = await crearCuenta(a, 'encargada');
      const respuesta = await entrar(cuenta).expect(200);
      expect(respuesta.body).not.toHaveProperty('mfa');
      const sesion = sesionDe(respuesta, cuenta);
      await perfil(sesion).expect(200);
      await peticionCentral(app, 'get', MFA, sesion).expect(403);
    });

    it('una contraseña incorrecta de una cuenta administrativa recibe el 401 genérico sin ingreso', async function () {
      const cuenta = await crearCuenta(a, 'dueno');
      await entrar(cuenta, 'otra-clave-1').expect(401);
      const { rows } = await poolPropietario().query(
        'SELECT 1 FROM mfa_ingresos_cuenta WHERE usuario_id = $1',
        [cuenta.id],
      );
      expect(rows).toHaveLength(0);
    });
  });

  describe('enrolamiento y verificación con TOTP y códigos de recuperación', function () {
    let dueno: Cuenta;
    let secreto: string;
    let paso: number;
    let codigos: string[];
    let sesion: SesionCentral;

    beforeAll(async function () {
      dueno = await crearCuenta(a, 'dueno');
    });

    it('sin factor no permite verificar y un código incorrecto no completa el enrolamiento', async function () {
      const { token } = await pendienteDe(dueno);
      await completar('/totp/verificar', token, { codigo: '123456' }).expect(409);
      await completar('/recuperacion', token, { codigo: 'AAAA-BBBB-CCCC-DDDD' }).expect(409);
      await completar('/totp/confirmar', token, { codigo: '123456' }).expect(409);
      await ingreso('post', '/totp', token).expect(200);
      await completar('/totp/confirmar', token, { codigo: '000000' }).expect(400);
    });

    it('al confirmar el TOTP abre la sesión y entrega diez códigos, sin guardar nada legible', async function () {
      const enrolada = await enrolarTotp(dueno);
      ({ secreto, paso, codigos, sesion } = enrolada);

      expect(codigos).toHaveLength(10);
      await perfil(sesion).expect(200);
      await ingreso('get', '', enrolada.token).expect(401);
      const { rows } = await poolPropietario().query<{ secreto: string; hashes: string[] }>(
        `SELECT t.secreto_cifrado AS secreto,
           (SELECT array_agg(codigo_hash) FROM mfa_codigos_recuperacion_cuenta c
             WHERE c.usuario_id = t.usuario_id) AS hashes
         FROM mfa_totp_cuenta t WHERE t.usuario_id = $1`,
        [dueno.id],
      );
      expect(rows[0].secreto).not.toContain(secreto);
      expect(rows[0].hashes).toHaveLength(10);
      for (const codigo of codigos) {
        expect(rows[0].hashes).not.toContain(codigo);
      }
    });

    it('con factor ya no permite enrolar otro durante el ingreso', async function () {
      const pendiente = await pendienteDe(dueno);
      expect(pendiente.requiere).toBe('verificacion');
      await ingreso('post', '/totp', pendiente.token).expect(409);
      await ingreso('post', '/passkeys/opciones-registro', pendiente.token).expect(409);
    });

    it('rechaza reutilizar el paso TOTP ya usado y acepta el siguiente una sola vez', async function () {
      const { token } = await pendienteDe(dueno);
      await completar('/totp/verificar', token, { codigo: codigoTotp(secreto, paso) }).expect(400);
      const verificada = await completar('/totp/verificar', token, {
        codigo: codigoTotp(secreto, paso + 1),
      }).expect(200);
      expect((verificada.body as RespuestaAccesoMfa).codigosRecuperacion).toBeNull();
      await perfil(sesionDe(verificada, dueno)).expect(200);

      const otro = await pendienteDe(dueno);
      await completar('/totp/verificar', otro.token, {
        codigo: codigoTotp(secreto, paso + 1),
      }).expect(400);
    });

    it('un código de recuperación sirve una sola vez y entrega su reemplazo', async function () {
      const primero = await pendienteDe(dueno);
      const usado = await completar('/recuperacion', primero.token, { codigo: codigos[0] }).expect(
        200,
      );
      expect((usado.body as RespuestaAccesoMfa).codigosRecuperacion).toHaveLength(1);
      const segundo = await pendienteDe(dueno);
      await completar('/recuperacion', segundo.token, { codigo: codigos[0] }).expect(400);
      const estado = await ingreso('get', '', segundo.token).expect(200);
      expect(estado.body).toMatchObject({
        requiere: 'verificacion',
        passkeys: 0,
        totp: true,
        codigosRecuperacion: 10,
      });
    });

    it('el ingreso no sirve desde el host de una empresa ni con la empresa del token cambiada', async function () {
      const { token } = await pendienteDe(dueno);
      await request(app.getHttpServer())
        .get(INGRESO)
        .set('Host', hostDeEmpresa(a.codigo))
        .set(ENCABEZADO_MFA, token)
        .expect(401);
      await ingreso('get', '', token.replace(/^\d+\./, `${b.id}.`)).expect(401);
      await ingreso('get', '', token).expect(200);
    });

    it('administra factores solo con reautenticación y revoca los accesos anteriores', async function () {
      const estado = await peticionCentral(app, 'get', MFA, sesion).expect(200);
      expect(estado.body).toMatchObject({
        requerido: true,
        totp: true,
        passkeys: [],
        codigosRecuperacionDisponibles: 10,
        codigosRecuperacionDeshabilitados: false,
      });
      await gestionar(sesion, '/codigos-recuperacion').expect(400);
      await gestionar(sesion, '/codigos-recuperacion', conCodigo(codigos[0])).expect(400);
      const regenerados = await gestionar(
        sesion,
        '/codigos-recuperacion',
        conCodigo(codigos[2]),
      ).expect(200);
      const nuevos = (regenerados.body as RespuestaAccesoMfa).codigosRecuperacion as string[];
      expect(nuevos).toHaveLength(10);
      await perfil(sesion).expect(401);
      const renovada = sesionDe(regenerados, dueno);
      await perfil(renovada).expect(200);

      const autenticador = new AutenticadorWebauthn(ORIGEN_CENTRAL_E2E, DOMINIO_E2E);
      const opciones = await gestionar(
        renovada,
        '/passkeys/opciones-registro',
        conCodigo(nuevos[0]),
      ).expect(200);
      expect((opciones.body as { rp: { id: string } }).rp.id).toBe(DOMINIO_E2E);
      const registrada = await gestionar(renovada, '/passkeys/registro', {
        respuesta: autenticador.registro(opciones.body as OpcionesDesafio),
      }).expect(200);
      await perfil(renovada).expect(401);
      const conPasskey = sesionDe(registrada, dueno);

      const factores = await peticionCentral(app, 'get', MFA, conPasskey).expect(200);
      const passkeys = (factores.body as { passkeys: { id: number }[] }).passkeys;
      expect(passkeys).toHaveLength(1);

      async function conPasskeyDe(actual: SesionCentral) {
        const desafio = await gestionar(actual, '/reautenticacion/opciones').expect(200);
        return {
          reautenticacion: {
            tipo: 'passkey',
            respuesta: autenticador.autenticacion(desafio.body as OpcionesDesafio),
          },
        };
      }

      const sinTotp = await gestionar(
        conPasskey,
        '/totp/eliminar',
        await conPasskeyDe(conPasskey),
      ).expect(200);
      const final = sesionDe(sinTotp, dueno);
      await perfil(conPasskey).expect(401);
      await gestionar(
        final,
        `/passkeys/${passkeys[0].id}/eliminar`,
        await conPasskeyDe(final),
      ).expect(409);
      await perfil(final).expect(200);
    });
  });

  describe('passkeys en el ingreso', function () {
    let administrador: Cuenta;
    let autenticador: AutenticadorWebauthn;

    beforeAll(async function () {
      administrador = await crearCuenta(a, 'administrador_tienda');
      autenticador = new AutenticadorWebauthn(ORIGEN_CENTRAL_E2E, DOMINIO_E2E);
    });

    it.each([null, `https://${hostDeEmpresa('otra')}`])(
      'no acepta escrituras con el Origin %s',
      async function (origen) {
        const { token } = await pendienteDe(administrador);
        const peticion = request(app.getHttpServer())
          .post(`${INGRESO}/passkeys/opciones-registro`)
          .set('Host', HOST_CENTRAL_E2E)
          .set(ENCABEZADO_MFA, token);
        await (origen ? peticion.set('Origin', origen) : peticion).expect(403);
      },
    );

    it('enrola una passkey y luego verifica con ella; rechaza origen, RP ID o desafío ajenos', async function () {
      const { token } = await pendienteDe(administrador);
      async function opcionesDe(ruta: string, ingresoActual: string): Promise<OpcionesDesafio> {
        return (await ingreso('post', ruta, ingresoActual).expect(200)).body as OpcionesDesafio;
      }
      const REGISTRO = '/passkeys/opciones-registro';
      await completar('/passkeys/registro', token, {
        respuesta: autenticador.registro(await opcionesDe(REGISTRO, token), {
          origen: 'https://otro.prueba',
        }),
      }).expect(400);
      const registrada = await completar('/passkeys/registro', token, {
        respuesta: autenticador.registro(await opcionesDe(REGISTRO, token)),
      }).expect(200);
      expect((registrada.body as RespuestaAccesoMfa).codigosRecuperacion).toHaveLength(10);
      await perfil(sesionDe(registrada, administrador)).expect(200);

      const verificacion = await pendienteDe(administrador);
      expect(verificacion.requiere).toBe('verificacion');
      await completar('/passkeys/verificar', verificacion.token, {
        respuesta: autenticador.autenticacion(
          await opcionesDe('/passkeys/opciones', verificacion.token),
          { rpId: 'otro.prueba' },
        ),
      }).expect(400);
      const respuesta = autenticador.autenticacion(
        await opcionesDe('/passkeys/opciones', verificacion.token),
      );
      const verificada = await completar('/passkeys/verificar', verificacion.token, {
        respuesta,
      }).expect(200);
      await perfil(sesionDe(verificada, administrador)).expect(200);

      const repetida = await pendienteDe(administrador);
      await completar('/passkeys/verificar', repetida.token, { respuesta }).expect(400);
    });
  });

  describe('sesiones', function () {
    it('la sesión abierta con MFA solo vale para la empresa verificada', async function () {
      const dueno = await crearCuenta(a, 'dueno');
      const { sesion } = await enrolarTotp(dueno);
      expect(sesion.cookie.startsWith(`${PREFIJO_COOKIE_SEGURA}${a.codigo}=`)).toBe(true);
      await perfil(sesion).expect(200);
      await perfil({ ...sesion, codigoEmpresa: b.codigo }).expect(401);
      const { rows } = await poolPropietario().query(
        `SELECT 1 FROM sesiones_cuenta
         WHERE usuario_id = $1 AND cerrada_en IS NULL AND mfa_verificado_en IS NOT NULL`,
        [dueno.id],
      );
      expect(rows).toHaveLength(1);
    });

    it('no crea una sesión sin MFA para una cuenta administrativa', async function () {
      const dueno = await crearCuenta(a, 'dueno');
      expect(
        await app.get(SesionesCuentaService).crear({
          empresaId: a.id,
          usuarioId: dueno.id,
          agente: 'prueba',
          aceptaciones: ACEPTACIONES_E2E,
        }),
      ).toBeNull();
    });

    it('si una cuenta gana un ámbito administrativo, sus sesiones sin MFA dejan de valer', async function () {
      const encargada = await crearCuenta(a, 'encargada');
      const sesion = sesionDe(await entrar(encargada).expect(200), encargada);
      await perfil(sesion).expect(200);

      const { rolId } = await clientePropietario().usuario.findUniqueOrThrow({
        where: { id: encargada.id },
      });
      await clientePropietario().rolPermiso.create({
        data: { empresaId: a.id, rolId: rolId as number, permiso: 'empleados.gestionar' },
      });
      try {
        await perfil(sesion).expect(401);
        expect((await pendienteDe(encargada)).requiere).toBe('enrolamiento');
      } finally {
        await clientePropietario().rolPermiso.deleteMany({
          where: { rolId: rolId as number, permiso: 'empleados.gestionar' },
        });
      }
    });
  });

  describe('límites de intentos', function () {
    it('tras cinco fallos bloquea la verificación de la cuenta, también con el código correcto', async function () {
      const desarrollador = await crearCuenta(b, 'desarrollador');
      const { codigos } = await enrolarTotp(desarrollador);
      const { token } = await pendienteDe(desarrollador);
      for (let intento = 0; intento < 2; intento += 1) {
        await completar('/recuperacion', token, { codigo: 'AAAA-BBBB-CCCC-DDDD' }).expect(400);
      }
      const limites = app.get(LimitesCuentasService);
      for (let intento = 0; intento < 3; intento += 1) {
        await limites.registrarFallo(
          intentoMfa('verificacion_mfa', '::ffff:127.0.0.1', b.id, desarrollador.id),
        );
      }
      await completar('/recuperacion', token, { codigo: codigos[0] }).expect(429);
      const { rows } = await poolPropietario().query(
        `SELECT 1 FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1 AND usado_en IS NOT NULL`,
        [desarrollador.id],
      );
      expect(rows).toHaveLength(0);
    });
  });
});
