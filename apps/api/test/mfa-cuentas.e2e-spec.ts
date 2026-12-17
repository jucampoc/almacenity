import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { IngresoMfaPendiente, RespuestaAccesoMfa } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { LimitesCuentasService } from './../src/seguridad/limites-cuentas/limites-cuentas.service';
import { intentoMfa } from './../src/seguridad/mfa/reglas-mfa';
import { SesionesCuentaService } from './../src/seguridad/sesiones/sesiones-cuenta.service';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import { ACEPTACIONES_E2E } from './cuentas-e2e';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { DOMINIO_E2E, HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { desactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

desactivarMfaAutomatico();

const PREFIJO_TELEFONO = '3990144';
const CLAVE = 'clave-mfa-e2e-1';
const COOKIE = '__Host-almacenity_sesion_';
const INGRESO = '/api/seguridad/mfa/ingreso';
const UMBRALES_ENTRADA = {
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '1000',
};

type Rol = 'dueno' | 'desarrollador' | 'administrador_tienda' | 'encargada';

interface Cuenta {
  id: number;
  telefono: string;
  correo: string;
}

interface Empresa {
  id: number;
  codigo: string;
  host: string;
  origen: string;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function cargaDe(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;
}

function cookiesDe(respuesta: request.Response): string[] {
  return (respuesta.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

describe('MFA de cuentas empresariales (e2e)', function () {
  let app: NestExpressApplication;
  let jwt: JwtService;
  let hashArgon: string;
  let telefonos = 0;
  const creadas: number[] = [];
  const empresas: Record<'a' | 'b', Empresa> = {
    a: { id: 0, codigo: '', host: '', origen: '' },
    b: { id: 0, codigo: '', host: '', origen: '' },
  };

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `mfa-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa MFA', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    const host = hostDeEmpresa(codigo);
    return { id: rows[0].id, codigo, host, origen: `https://${host}` };
  }

  async function crearCuenta(empresa: Empresa, rol: Rol): Promise<Cuenta> {
    telefonos += 1;
    const telefono = `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`;
    const correo = `mfa.${sufijo()}@prueba.co`;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: `Cuenta ${rol}`,
        telefono,
        correo,
        ...(await asignacionDeRol(rol, empresa.id)),
        contrasenaHash: hashArgon,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [usuario.id],
    );
    return { id: usuario.id, telefono, correo };
  }

  function servidor() {
    return request(app.getHttpServer());
  }

  function iniciarHeredado(empresa: Empresa, cuenta: Cuenta, contrasena = CLAVE) {
    return servidor()
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', empresa.host)
      .send({ telefono: cuenta.telefono, contrasena });
  }

  async function pendienteHeredado(empresa: Empresa, cuenta: Cuenta): Promise<IngresoMfaPendiente> {
    const respuesta = await iniciarHeredado(empresa, cuenta).expect(200);
    expect(respuesta.body).not.toHaveProperty('tokenAcceso');
    return (respuesta.body as { mfa: IngresoMfaPendiente }).mfa;
  }

  function ingreso(
    metodo: 'get' | 'post',
    ruta: string,
    token: string,
    opciones: { host: string; origen?: string | null },
  ) {
    let peticion = servidor()
      [metodo](`${INGRESO}${ruta}`)
      .set('Host', opciones.host)
      .set('X-Almacenity-Mfa', token);
    if (opciones.origen) {
      peticion = peticion.set('Origin', opciones.origen);
    }
    return peticion;
  }

  function heredado(empresa: Empresa) {
    return { host: empresa.host, origen: empresa.origen };
  }

  const CENTRAL = { host: HOST_CENTRAL_E2E, origen: ORIGEN_CENTRAL_E2E };

  function conToken(metodo: 'get' | 'post', ruta: string, empresa: Empresa, token: string) {
    return servidor()
      [metodo](ruta)
      .set('Host', empresa.host)
      .set('Origin', empresa.origen)
      .set('Authorization', `Bearer ${token}`);
  }

  function perfil(empresa: Empresa, token: string) {
    return conToken('get', '/api/seguridad/perfil', empresa, token);
  }

  async function enrolarTotp(
    token: string,
    opciones: { host: string; origen?: string | null },
  ): Promise<{ secreto: string; paso: number; respuesta: RespuestaAccesoMfa }> {
    const registro = await ingreso('post', '/totp', token, opciones).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    const paso = pasoDeTiempo(Date.now());
    const confirmada = await ingreso('post', '/totp/confirmar', token, opciones)
      .send({ codigo: codigoTotp(secreto, paso) })
      .expect(200);
    return { secreto, paso, respuesta: confirmada.body as RespuestaAccesoMfa };
  }

  function tokenDe(respuesta: RespuestaAccesoMfa): string {
    if (respuesta.acceso.metodo !== 'heredado') {
      throw new Error('Se esperaba un acceso heredado');
    }
    return respuesta.acceso.tokenAcceso;
  }

  const previas: Record<string, string | undefined> = {};

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(UMBRALES_ENTRADA)) {
      previas[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hashArgon = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    jwt = app.get(JwtService);
    empresas.a = await crearEmpresa();
    empresas.b = await crearEmpresa();
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba(creadas);
    await app.close();
    for (const [variable, valor] of Object.entries(previas)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  describe('quién debe usar MFA', function () {
    it.each(['dueno', 'desarrollador', 'administrador_tienda'] as const)(
      'el inicio heredado de %s no entrega token: solo un ingreso limitado al enrolamiento',
      async function (rol) {
        const cuenta = await crearCuenta(empresas.a, rol);
        const respuesta = await iniciarHeredado(empresas.a, cuenta).expect(200);

        expect(Object.keys(respuesta.body as object)).toEqual(['mfa']);
        const pendiente = (respuesta.body as { mfa: IngresoMfaPendiente }).mfa;
        expect(pendiente.requiere).toBe('enrolamiento');
        expect(pendiente.token).toMatch(new RegExp(`^${empresas.a.id}\\.`));
        await perfil(empresas.a, pendiente.token).expect(401);
        await servidor()
          .get('/api/seguridad/perfil')
          .set('Host', empresas.a.host)
          .set('X-Almacenity-Mfa', pendiente.token)
          .expect(401);
        await ingreso('get', '', pendiente.token, heredado(empresas.a)).expect(200).expect({
          requiere: 'enrolamiento',
          passkeys: 0,
          totp: false,
          codigosRecuperacion: 0,
          aceptaciones: [],
        });
      },
    );

    it('una cuenta sin ámbito administrativo conserva el inicio heredado sin MFA', async function () {
      const cuenta = await crearCuenta(empresas.a, 'encargada');
      const respuesta = await iniciarHeredado(empresas.a, cuenta).expect(200);
      const token = (respuesta.body as { tokenAcceso: string }).tokenAcceso;

      expect(cargaDe(token)).not.toHaveProperty('mfa');
      await perfil(empresas.a, token).expect(200);
      await conToken('get', '/api/seguridad/mfa', empresas.a, token).expect(403);
    });

    it('una contraseña incorrecta de una cuenta administrativa recibe el 401 genérico sin ingreso', async function () {
      const cuenta = await crearCuenta(empresas.a, 'dueno');
      await iniciarHeredado(empresas.a, cuenta, 'otra-clave-1').expect(401);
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
    let tokenA: string;

    beforeAll(async function () {
      dueno = await crearCuenta(empresas.a, 'dueno');
    });

    it('sin factor no permite verificar y un código incorrecto no completa el enrolamiento', async function () {
      const pendiente = await pendienteHeredado(empresas.a, dueno);
      await ingreso('post', '/totp/verificar', pendiente.token, heredado(empresas.a))
        .send({ codigo: '123456' })
        .expect(409);
      await ingreso('post', '/recuperacion', pendiente.token, heredado(empresas.a))
        .send({ codigo: 'AAAA-BBBB-CCCC-DDDD' })
        .expect(409);
      await ingreso('post', '/totp/confirmar', pendiente.token, heredado(empresas.a))
        .send({ codigo: '123456' })
        .expect(409);
      await ingreso('post', '/totp', pendiente.token, heredado(empresas.a)).expect(200);
      await ingreso('post', '/totp/confirmar', pendiente.token, heredado(empresas.a))
        .send({ codigo: '000000' })
        .expect(400);
    });

    it('al confirmar el TOTP entrega un JWT con prueba MFA y diez códigos de un solo uso', async function () {
      const pendiente = await pendienteHeredado(empresas.a, dueno);
      const enrolado = await enrolarTotp(pendiente.token, heredado(empresas.a));
      secreto = enrolado.secreto;
      paso = enrolado.paso;
      codigos = enrolado.respuesta.codigosRecuperacion ?? [];
      tokenA = tokenDe(enrolado.respuesta);

      expect(codigos).toHaveLength(10);
      expect(cargaDe(tokenA)).toMatchObject({ sub: dueno.id, empresaId: empresas.a.id, mfa: true });
      await perfil(empresas.a, tokenA).expect(200);
      await ingreso('get', '', pendiente.token, heredado(empresas.a)).expect(401);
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
      const pendiente = await pendienteHeredado(empresas.a, dueno);
      expect(pendiente.requiere).toBe('verificacion');
      await ingreso('post', '/totp', pendiente.token, heredado(empresas.a)).expect(409);
      await ingreso(
        'post',
        '/passkeys/opciones-registro',
        pendiente.token,
        heredado(empresas.a),
      ).expect(409);
    });

    it('rechaza reutilizar el paso TOTP ya usado y acepta el siguiente una sola vez', async function () {
      const pendiente = await pendienteHeredado(empresas.a, dueno);
      await ingreso('post', '/totp/verificar', pendiente.token, heredado(empresas.a))
        .send({ codigo: codigoTotp(secreto, paso) })
        .expect(400);
      const verificada = await ingreso(
        'post',
        '/totp/verificar',
        pendiente.token,
        heredado(empresas.a),
      )
        .send({ codigo: codigoTotp(secreto, paso + 1) })
        .expect(200);
      expect((verificada.body as RespuestaAccesoMfa).codigosRecuperacion).toBeNull();
      await perfil(empresas.a, tokenDe(verificada.body as RespuestaAccesoMfa)).expect(200);

      const otro = await pendienteHeredado(empresas.a, dueno);
      await ingreso('post', '/totp/verificar', otro.token, heredado(empresas.a))
        .send({ codigo: codigoTotp(secreto, paso + 1) })
        .expect(400);
    });

    it('un código de recuperación sirve una sola vez', async function () {
      const primero = await pendienteHeredado(empresas.a, dueno);
      await ingreso('post', '/recuperacion', primero.token, heredado(empresas.a))
        .send({ codigo: codigos[0] })
        .expect(200);
      const segundo = await pendienteHeredado(empresas.a, dueno);
      await ingreso('post', '/recuperacion', segundo.token, heredado(empresas.a))
        .send({ codigo: codigos[0] })
        .expect(400);
      await ingreso('get', '', segundo.token, heredado(empresas.a)).expect(200).expect({
        requiere: 'verificacion',
        passkeys: 0,
        totp: true,
        codigosRecuperacion: 10,
        aceptaciones: [],
      });
    });

    it('un JWT heredado sin prueba MFA, con una prueba falsificada o de otra versión no da acceso', async function () {
      await perfil(
        empresas.a,
        await jwt.signAsync({ sub: dueno.id, nombre: 'Dueño', empresaId: empresas.a.id }),
      ).expect(401);
      await perfil(
        empresas.a,
        await jwt.signAsync({
          sub: dueno.id,
          nombre: 'Dueño',
          empresaId: empresas.a.id,
          mfa: true,
        }),
      ).expect(401);
      const vc = cargaDe(tokenA).vc as number;
      await perfil(
        empresas.a,
        await jwt.signAsync({
          sub: dueno.id,
          nombre: 'Dueño',
          empresaId: empresas.a.id,
          mfa: true,
          vc: vc - 1,
        }),
      ).expect(401);
      await perfil(empresas.a, tokenA).expect(200);
    });

    it('el ingreso no sirve desde el host de otra empresa ni con la empresa del token cambiada', async function () {
      const pendiente = await pendienteHeredado(empresas.a, dueno);
      await ingreso('get', '', pendiente.token, heredado(empresas.b)).expect(401);
      await ingreso('get', '', pendiente.token, CENTRAL).expect(401);
      const cambiado = pendiente.token.replace(/^\d+\./, `${empresas.b.id}.`);
      await ingreso('get', '', cambiado, heredado(empresas.b)).expect(401);
      await ingreso('get', '', pendiente.token, heredado(empresas.a)).expect(200);
    });

    it('administra factores solo con reautenticación y revoca los accesos anteriores', async function () {
      await conToken('get', '/api/seguridad/mfa', empresas.a, tokenA)
        .expect(200)
        .expect(function (respuesta) {
          expect(respuesta.body).toMatchObject({
            requerido: true,
            totp: true,
            passkeys: [],
            codigosRecuperacionDisponibles: 10,
            codigosRecuperacionDeshabilitados: false,
          });
        });
      await conToken('post', '/api/seguridad/mfa/codigos-recuperacion', empresas.a, tokenA)
        .send({})
        .expect(400);
      await conToken('post', '/api/seguridad/mfa/codigos-recuperacion', empresas.a, tokenA)
        .send({ reautenticacion: { tipo: 'recuperacion', codigo: codigos[0] } })
        .expect(400);
      const regenerados = await conToken(
        'post',
        '/api/seguridad/mfa/codigos-recuperacion',
        empresas.a,
        tokenA,
      )
        .send({ reautenticacion: { tipo: 'recuperacion', codigo: codigos[2] } })
        .expect(200);
      const cuerpo = regenerados.body as RespuestaAccesoMfa;
      expect(cuerpo.codigosRecuperacion).toHaveLength(10);
      await perfil(empresas.a, tokenA).expect(401);
      const nuevo = tokenDe(cuerpo);
      await perfil(empresas.a, nuevo).expect(200);

      const autenticador = new AutenticadorWebauthn(empresas.a.origen, DOMINIO_E2E);
      const opciones = await conToken(
        'post',
        '/api/seguridad/mfa/passkeys/opciones-registro',
        empresas.a,
        nuevo,
      )
        .send({ reautenticacion: { tipo: 'recuperacion', codigo: cuerpo.codigosRecuperacion![0] } })
        .expect(200);
      expect((opciones.body as { rp: { id: string } }).rp.id).toBe(DOMINIO_E2E);
      const registrada = await conToken(
        'post',
        '/api/seguridad/mfa/passkeys/registro',
        empresas.a,
        nuevo,
      )
        .send({ respuesta: autenticador.registro(opciones.body as OpcionesDesafio) })
        .expect(200);
      await perfil(empresas.a, nuevo).expect(401);
      const conPasskey = tokenDe(registrada.body as RespuestaAccesoMfa);

      const estado = await conToken('get', '/api/seguridad/mfa', empresas.a, conPasskey).expect(
        200,
      );
      const passkeys = (estado.body as { passkeys: { id: number }[] }).passkeys;
      expect(passkeys).toHaveLength(1);

      const desafio = await conToken(
        'post',
        '/api/seguridad/mfa/reautenticacion/opciones',
        empresas.a,
        conPasskey,
      ).expect(200);
      const sinTotp = await conToken(
        'post',
        '/api/seguridad/mfa/totp/eliminar',
        empresas.a,
        conPasskey,
      )
        .send({
          reautenticacion: {
            tipo: 'passkey',
            respuesta: autenticador.autenticacion(desafio.body as OpcionesDesafio),
          },
        })
        .expect(200);
      const final = tokenDe(sinTotp.body as RespuestaAccesoMfa);
      await perfil(empresas.a, conPasskey).expect(401);

      const ultima = await conToken(
        'post',
        '/api/seguridad/mfa/reautenticacion/opciones',
        empresas.a,
        final,
      ).expect(200);
      await conToken(
        'post',
        `/api/seguridad/mfa/passkeys/${passkeys[0].id}/eliminar`,
        empresas.a,
        final,
      )
        .send({
          reautenticacion: {
            tipo: 'passkey',
            respuesta: autenticador.autenticacion(ultima.body as OpcionesDesafio),
          },
        })
        .expect(409);
      await perfil(empresas.a, final).expect(200);
    });
  });

  describe('passkeys en el ingreso', function () {
    let administrador: Cuenta;
    let autenticador: AutenticadorWebauthn;

    beforeAll(async function () {
      administrador = await crearCuenta(empresas.a, 'administrador_tienda');
      autenticador = new AutenticadorWebauthn(empresas.a.origen, DOMINIO_E2E);
    });

    it('sin un Origin del mismo host no ofrece passkeys', async function () {
      const pendiente = await pendienteHeredado(empresas.a, administrador);
      await ingreso('post', '/passkeys/opciones-registro', pendiente.token, {
        host: empresas.a.host,
      }).expect(400);
      await ingreso('post', '/passkeys/opciones-registro', pendiente.token, {
        host: empresas.a.host,
        origen: empresas.b.origen,
      }).expect(400);
    });

    it('enrola una passkey y luego verifica con ella; rechaza origen, RP ID o desafío ajenos', async function () {
      const pendiente = await pendienteHeredado(empresas.a, administrador);
      const opciones = await ingreso(
        'post',
        '/passkeys/opciones-registro',
        pendiente.token,
        heredado(empresas.a),
      ).expect(200);
      await ingreso('post', '/passkeys/registro', pendiente.token, heredado(empresas.a))
        .send({
          respuesta: autenticador.registro(opciones.body as OpcionesDesafio, {
            origen: 'https://otro.prueba',
          }),
        })
        .expect(400);
      const otras = await ingreso(
        'post',
        '/passkeys/opciones-registro',
        pendiente.token,
        heredado(empresas.a),
      ).expect(200);
      const registrada = await ingreso(
        'post',
        '/passkeys/registro',
        pendiente.token,
        heredado(empresas.a),
      )
        .send({ respuesta: autenticador.registro(otras.body as OpcionesDesafio) })
        .expect(200);
      const cuerpo = registrada.body as RespuestaAccesoMfa;
      expect(cuerpo.codigosRecuperacion).toHaveLength(10);
      await perfil(empresas.a, tokenDe(cuerpo)).expect(200);

      const verificacion = await pendienteHeredado(empresas.a, administrador);
      expect(verificacion.requiere).toBe('verificacion');
      const desafio = await ingreso(
        'post',
        '/passkeys/opciones',
        verificacion.token,
        heredado(empresas.a),
      ).expect(200);
      await ingreso('post', '/passkeys/verificar', verificacion.token, heredado(empresas.a))
        .send({
          respuesta: autenticador.autenticacion(desafio.body as OpcionesDesafio, {
            rpId: 'otro.prueba',
          }),
        })
        .expect(400);
      const nuevo = await ingreso(
        'post',
        '/passkeys/opciones',
        verificacion.token,
        heredado(empresas.a),
      ).expect(200);
      const respuesta = autenticador.autenticacion(nuevo.body as OpcionesDesafio);
      const verificada = await ingreso(
        'post',
        '/passkeys/verificar',
        verificacion.token,
        heredado(empresas.a),
      )
        .send({ respuesta })
        .expect(200);
      await perfil(empresas.a, tokenDe(verificada.body as RespuestaAccesoMfa)).expect(200);

      const repetida = await pendienteHeredado(empresas.a, administrador);
      await ingreso('post', '/passkeys/verificar', repetida.token, heredado(empresas.a))
        .send({ respuesta })
        .expect(400);
    });
  });

  describe('entrada central', function () {
    let dueno: Cuenta;

    beforeAll(async function () {
      dueno = await crearCuenta(empresas.a, 'dueno');
    });

    function entrar(cuenta: Cuenta, empresa: Empresa) {
      return servidor()
        .post('/api/seguridad/entrada')
        .set('Host', HOST_CENTRAL_E2E)
        .set('Origin', ORIGEN_CENTRAL_E2E)
        .send({
          codigoEmpresa: empresa.codigo,
          correo: cuenta.correo,
          contrasena: CLAVE,
          aceptaciones: ACEPTACIONES_E2E,
        });
    }

    function conCookie(ruta: string, codigo: string, cookie: string) {
      return servidor()
        .get(ruta)
        .set('Host', HOST_CENTRAL_E2E)
        .set('X-Almacenity-Empresa', codigo)
        .set('Cookie', cookie);
    }

    it('no fija cookie antes del MFA y la sesión solo vale para la empresa verificada', async function () {
      const respuesta = await entrar(dueno, empresas.a).expect(200);
      expect(cookiesDe(respuesta)).toHaveLength(0);
      const pendiente = respuesta.body as { codigoEmpresa: string; mfa: IngresoMfaPendiente };
      expect(pendiente.codigoEmpresa).toBe(empresas.a.codigo);

      await ingreso('get', '', pendiente.mfa.token, heredado(empresas.a)).expect(401);
      await ingreso('post', '/totp', pendiente.mfa.token, {
        host: HOST_CENTRAL_E2E,
        origen: 'https://otro.prueba',
      }).expect(403);
      const registro = await ingreso('post', '/totp', pendiente.mfa.token, CENTRAL).expect(200);
      expect(cookiesDe(registro)).toHaveLength(0);
      const secreto = (registro.body as { secreto: string }).secreto;
      const confirmada = await ingreso('post', '/totp/confirmar', pendiente.mfa.token, CENTRAL)
        .send({
          codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())),
          aceptaciones: ACEPTACIONES_E2E,
        })
        .expect(200);
      const cuerpo = confirmada.body as RespuestaAccesoMfa;
      expect(cuerpo.acceso).toMatchObject({ metodo: 'central', codigoEmpresa: empresas.a.codigo });
      const [cookie] = cookiesDe(confirmada);
      expect(cookie.startsWith(`${COOKIE}${empresas.a.codigo}=`)).toBe(true);
      const par = cookie.split(';')[0];

      await conCookie('/api/seguridad/perfil', empresas.a.codigo, par).expect(200);
      await conCookie('/api/seguridad/perfil', empresas.b.codigo, par).expect(401);
      const { rows } = await poolPropietario().query(
        `SELECT 1 FROM sesiones_cuenta
         WHERE usuario_id = $1 AND cerrada_en IS NULL AND mfa_verificado_en IS NOT NULL`,
        [dueno.id],
      );
      expect(rows).toHaveLength(1);
    });

    it('una sesión por cookie sin MFA de una cuenta administrativa no autoriza nada', async function () {
      const creada = await app.get(SesionesCuentaService).crear({
        empresaId: empresas.a.id,
        usuarioId: dueno.id,
        agente: 'prueba',
      });
      const par = `${COOKIE}${empresas.a.codigo}=${creada!.identificador}`;
      await conCookie('/api/seguridad/perfil', empresas.a.codigo, par).expect(401);
    });

    it('si una cuenta gana un ámbito administrativo, sus sesiones sin MFA dejan de valer', async function () {
      const encargada = await crearCuenta(empresas.a, 'encargada');
      const respuesta = await entrar(encargada, empresas.a).expect(200);
      const par = cookiesDe(respuesta)[0].split(';')[0];
      const heredadoResp = await iniciarHeredado(empresas.a, encargada).expect(200);
      const token = (heredadoResp.body as { tokenAcceso: string }).tokenAcceso;
      await conCookie('/api/seguridad/perfil', empresas.a.codigo, par).expect(200);
      await perfil(empresas.a, token).expect(200);

      const { rows } = await poolPropietario().query<{ rol_id: number }>(
        'SELECT rol_id FROM usuarios WHERE id = $1',
        [encargada.id],
      );
      await clientePropietario().rolPermiso.create({
        data: { empresaId: empresas.a.id, rolId: rows[0].rol_id, permiso: 'empleados.gestionar' },
      });
      try {
        await conCookie('/api/seguridad/perfil', empresas.a.codigo, par).expect(401);
        await perfil(empresas.a, token).expect(401);
        const nuevo = await iniciarHeredado(empresas.a, encargada).expect(200);
        expect(nuevo.body).toHaveProperty('mfa');
      } finally {
        await clientePropietario().rolPermiso.deleteMany({
          where: { rolId: rows[0].rol_id, permiso: 'empleados.gestionar' },
        });
      }
    });
  });

  describe('límites de intentos', function () {
    it('tras cinco fallos bloquea la verificación de la cuenta, también con el código correcto', async function () {
      const desarrollador = await crearCuenta(empresas.b, 'desarrollador');
      const pendiente = await pendienteHeredado(empresas.b, desarrollador);
      const enrolado = await enrolarTotp(pendiente.token, heredado(empresas.b));
      const codigos = enrolado.respuesta.codigosRecuperacion ?? [];

      const verificacion = await pendienteHeredado(empresas.b, desarrollador);
      for (let intento = 0; intento < 2; intento += 1) {
        await ingreso('post', '/recuperacion', verificacion.token, heredado(empresas.b))
          .send({ codigo: 'AAAA-BBBB-CCCC-DDDD' })
          .expect(400);
      }
      const limites = app.get(LimitesCuentasService);
      for (let intento = 0; intento < 3; intento += 1) {
        await limites.registrarFallo(
          intentoMfa('verificacion_mfa', '::ffff:127.0.0.1', empresas.b.id, desarrollador.id),
        );
      }
      await ingreso('post', '/recuperacion', verificacion.token, heredado(empresas.b))
        .send({ codigo: codigos[0] })
        .expect(429);
      const { rows } = await poolPropietario().query(
        `SELECT 1 FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1 AND usado_en IS NOT NULL`,
        [desarrollador.id],
      );
      expect(rows).toHaveLength(0);
    });
  });
});
