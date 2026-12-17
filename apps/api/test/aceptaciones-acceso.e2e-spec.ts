import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  CODIGO_ACEPTACIONES_PENDIENTES,
  type AceptacionesAcceso,
  type IngresoMfaPendiente,
  type RespuestaAccesoMfa,
  type TextoLegal,
} from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { PrismaService } from './../src/prisma/prisma.service';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import {
  MENSAJE_ACCESO_SIN_TEXTOS,
  MENSAJE_ACEPTACIONES_PENDIENTES,
  MENSAJE_SESION_SIN_ACEPTACIONES,
  MENSAJE_TEXTOS_CAMBIARON,
} from './../src/seguridad/cuentas/mensajes-cuentas';
import { TextosLegalesService } from './../src/seguridad/cuentas/textos-legales';
import { EnlacesCuentaService } from './../src/seguridad/enlaces/enlaces-cuenta.service';
import {
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
  PREFIJO_COOKIE_SEGURA,
} from './../src/seguridad/sesiones/reglas-sesiones';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  ACEPTACIONES_E2E,
  cookieDeSesionCentral,
  datosActivacion,
  ENCABEZADO_MFA,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const CLAVE = 'clave-aceptaciones-1';
const CLAVE_NUEVA = 'clave-aceptaciones-2';
const PREFIJO_TELEFONO = '3990177';
const PERFIL = '/api/seguridad/perfil';
const INGRESO = '/api/seguridad/mfa/ingreso';
const UMBRALES: Record<string, string> = {
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '1000',
  LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP: '1000',
};

interface Empresa {
  id: number;
  codigo: string;
}

interface Cuenta {
  id: number;
  correo: string;
  telefono: string;
  empresa: Empresa;
}

interface Aceptacion {
  empresa_id: number;
  finalidad: string;
  version: string;
  reciente: boolean;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function textosDe(respuesta: request.Response): string[] {
  const cuerpo = respuesta.body as { codigo: string; textos: TextoLegal[] };
  expect(cuerpo.codigo).toBe(CODIGO_ACEPTACIONES_PENDIENTES);
  return cuerpo.textos.map(function (texto) {
    expect(texto.url).toMatch(/^https?:/);
    return `${texto.finalidad}:${texto.version}`;
  });
}

describe('Aceptaciones vigentes en el acceso central, D235 (e2e)', function () {
  let app: NestExpressApplication;
  let hashArgon: string;
  let originales: TextoLegal[];
  let a: Empresa;
  let b: Empresa;
  let telefonos = 0;
  const creadas: number[] = [];
  const previas: Record<string, string | undefined> = {};

  const TERMINOS = `terminos:${ACEPTACIONES_E2E.terminos}`;
  const AVISO = `aviso_tratamiento:${ACEPTACIONES_E2E.avisoTratamiento}`;

  function configurarTextos(textos: TextoLegal[] | null): void {
    Object.assign(app.get(TextosLegalesService), { textos });
  }

  function cambiarTerminos(version: string): void {
    configurarTextos(
      originales.map(function (texto) {
        return texto.finalidad === 'terminos' ? { ...texto, version } : texto;
      }),
    );
  }

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `aceptar-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de aceptaciones', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    empresa: Empresa,
    rol: RolDeSemilla = 'encargada',
    correo = `aceptar.${sufijo()}@prueba.co`,
    verificado = true,
  ): Promise<Cuenta> {
    telefonos += 1;
    const telefono = `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta heredada e2e',
        telefono,
        correo,
        ...(await asignacionDeRol(rol, empresa.id)),
        contrasenaHash: hashArgon,
      },
    });
    if (verificado) {
      await poolPropietario().query(
        'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
        [usuario.id],
      );
    }
    return { id: usuario.id, correo, telefono, empresa };
  }

  function entrar(cuenta: Cuenta, aceptaciones?: AceptacionesAcceso, contrasena = CLAVE) {
    return peticionCentral(app, 'post', '/api/seguridad/entrada').send({
      codigoEmpresa: cuenta.empresa.codigo,
      correo: cuenta.correo,
      contrasena,
      ...(aceptaciones ? { aceptaciones } : {}),
    });
  }

  function sesionDe(respuesta: request.Response, cuenta: Cuenta): SesionCentral {
    return {
      cookie: cookieDeSesionCentral(respuesta) as string,
      codigoEmpresa: cuenta.empresa.codigo,
    };
  }

  function enIngreso(metodo: 'get' | 'post', ruta: string, token: string) {
    return peticionCentral(app, metodo, `${INGRESO}${ruta}`).set(ENCABEZADO_MFA, token);
  }

  async function aceptaciones(cuenta: Cuenta): Promise<Aceptacion[]> {
    const { rows } = await poolPropietario().query<Aceptacion>(
      `SELECT empresa_id, finalidad::text AS finalidad, version,
              aceptado_en > now() - interval '5 minutes' AS reciente
       FROM aceptaciones_cuenta WHERE usuario_id = $1 ORDER BY id`,
      [cuenta.id],
    );
    return rows;
  }

  async function versiones(cuenta: Cuenta): Promise<string[]> {
    return (await aceptaciones(cuenta)).map(function (fila) {
      return `${fila.finalidad}:${fila.version}`;
    });
  }

  async function sesionesDe(cuenta: Cuenta) {
    const { rows } = await poolPropietario().query<{ abierta: boolean; mfa: boolean }>(
      `SELECT cerrada_en IS NULL AS abierta, mfa_verificado_en IS NOT NULL AS mfa
       FROM sesiones_cuenta WHERE usuario_id = $1 ORDER BY id`,
      [cuenta.id],
    );
    return rows;
  }

  async function sesionSinAceptar(cuenta: Cuenta): Promise<SesionCentral> {
    const identificador = generarIdentificadorSesionCuenta();
    await poolPropietario().query(
      `INSERT INTO sesiones_cuenta
         (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en, mfa_verificado_en)
       SELECT empresa_id, id, $2, version_credencial, CURRENT_TIMESTAMP + interval '12 hours',
              CURRENT_TIMESTAMP
       FROM usuarios WHERE id = $1`,
      [cuenta.id, hashDeSesionCuenta(identificador)],
    );
    return {
      cookie: `${PREFIJO_COOKIE_SEGURA}${cuenta.empresa.codigo}=${identificador}`,
      codigoEmpresa: cuenta.empresa.codigo,
    };
  }

  async function emitirEnlace(
    cuenta: Cuenta,
    proposito: 'restablecimiento_contrasena' | 'migracion_cuenta',
  ): Promise<string> {
    const enlace = await app.get(PrismaService).enEmpresaDeSesion(cuenta.empresa.id, function (tx) {
      return app
        .get(EnlacesCuentaService)
        .emitir({ empresaId: cuenta.empresa.id, usuarioId: cuenta.id, proposito }, tx);
    });
    return enlace.token;
  }

  async function pendienteMfa(cuenta: Cuenta): Promise<IngresoMfaPendiente> {
    const respuesta = await entrar(cuenta).expect(200);
    expect(respuesta.headers['set-cookie']).toBeUndefined();
    return (respuesta.body as { mfa: IngresoMfaPendiente }).mfa;
  }

  async function enrolada(cuenta: Cuenta) {
    const { token } = await pendienteMfa(cuenta);
    const registro = await enIngreso('post', '/totp', token).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    const confirmada = await enIngreso('post', '/totp/confirmar', token)
      .send({
        codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())),
        aceptaciones: ACEPTACIONES_E2E,
      })
      .expect(200);
    const cuerpo = confirmada.body as RespuestaAccesoMfa;
    return {
      codigos: cuerpo.codigosRecuperacion as string[],
      sesion: sesionDe(confirmada, cuenta),
    };
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(UMBRALES)) {
      previas[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hashArgon = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    originales = app.get(TextosLegalesService).textos as TextoLegal[];
    a = await crearEmpresa();
    b = await crearEmpresa();
  });

  afterEach(function () {
    configurarTextos(originales);
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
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

  describe('cuentas sin MFA', function () {
    it('sin aceptaciones no crea la sesión; al aceptar registra empresa, cuenta, finalidad, versión y fecha', async function () {
      const cuenta = await crearCuenta(a);
      const pendiente = await entrar(cuenta).expect(409);
      expect((pendiente.body as { message: string }).message).toBe(MENSAJE_ACEPTACIONES_PENDIENTES);
      expect(textosDe(pendiente)).toEqual([TERMINOS, AVISO]);
      expect(pendiente.headers['set-cookie']).toBeUndefined();
      expect(await sesionesDe(cuenta)).toEqual([]);
      expect(await aceptaciones(cuenta)).toEqual([]);

      const respuesta = await entrar(cuenta, ACEPTACIONES_E2E).expect(200);
      await peticionCentral(app, 'get', PERFIL, sesionDe(respuesta, cuenta)).expect(200);
      expect(await aceptaciones(cuenta)).toEqual([
        {
          empresa_id: a.id,
          finalidad: 'terminos',
          version: ACEPTACIONES_E2E.terminos,
          reciente: true,
        },
        {
          empresa_id: a.id,
          finalidad: 'aviso_tratamiento',
          version: ACEPTACIONES_E2E.avisoTratamiento,
          reciente: true,
        },
      ]);
    });

    it.each([
      ['solo los términos', { terminos: ACEPTACIONES_E2E.terminos }, 409],
      ['solo el aviso', { avisoTratamiento: ACEPTACIONES_E2E.avisoTratamiento }, 409],
      ['una versión inventada', { ...ACEPTACIONES_E2E, terminos: 'otra' }, 409],
      ['valores que no son versiones', { terminos: true, avisoTratamiento: true }, 400],
    ])(
      'una llamada directa con %s no registra nada ni entra',
      async function (_caso, cuerpo, estado) {
        const cuenta = await crearCuenta(a);
        const respuesta = await entrar(cuenta, cuerpo as AceptacionesAcceso).expect(estado);
        expect(respuesta.headers['set-cookie']).toBeUndefined();
        expect(await aceptaciones(cuenta)).toEqual([]);
        expect(await sesionesDe(cuenta)).toEqual([]);
      },
    );

    it('con las versiones vigentes no las vuelve a pedir ni las repite', async function () {
      const cuenta = await crearCuenta(a);
      await entrar(cuenta, ACEPTACIONES_E2E).expect(200);
      await entrar(cuenta).expect(200);
      await entrar(cuenta, ACEPTACIONES_E2E).expect(200);
      expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
    });

    it('con una versión desactualizada pide solo ese texto y conserva el historial', async function () {
      const cuenta = await crearCuenta(a);
      await entrar(cuenta, ACEPTACIONES_E2E).expect(200);
      cambiarTerminos('terminos-de-prueba-nuevos');

      expect(textosDe(await entrar(cuenta).expect(409))).toEqual([
        'terminos:terminos-de-prueba-nuevos',
      ]);
      const anterior = await entrar(cuenta, ACEPTACIONES_E2E).expect(409);
      expect((anterior.body as { message: string }).message).toBe(MENSAJE_TEXTOS_CAMBIARON);
      await entrar(cuenta, { terminos: 'terminos-de-prueba-nuevos' }).expect(200);
      expect(await versiones(cuenta)).toEqual([
        TERMINOS,
        AVISO,
        'terminos:terminos-de-prueba-nuevos',
      ]);
    });

    it('con credenciales incorrectas responde el 401 genérico, sin textos y sin registrar', async function () {
      const cuenta = await crearCuenta(a);
      const errada = await entrar(cuenta, ACEPTACIONES_E2E, 'clave-equivocada').expect(401);
      const inexistente = await entrar(
        { ...cuenta, correo: 'nadie@prueba.co' },
        ACEPTACIONES_E2E,
      ).expect(401);
      expect(errada.body).toEqual(inexistente.body);
      expect(errada.body).not.toHaveProperty('textos');
      expect(await aceptaciones(cuenta)).toEqual([]);
    });

    it('la aceptación de una empresa no sirve para la cuenta del mismo correo en otra', async function () {
      const correo = `compartido.${sufijo()}@prueba.co`;
      const enA = await crearCuenta(a, 'encargada', correo);
      const enB = await crearCuenta(b, 'encargada', correo);
      await entrar(enA, ACEPTACIONES_E2E).expect(200);

      expect(textosDe(await entrar(enB).expect(409))).toEqual([TERMINOS, AVISO]);
      expect(await aceptaciones(enB)).toEqual([]);
    });

    it('entradas simultáneas registran cada versión una sola vez', async function () {
      const cuenta = await crearCuenta(a);
      const respuestas = await Promise.all(
        [1, 2, 3].map(function () {
          return entrar(cuenta, ACEPTACIONES_E2E);
        }),
      );
      expect(
        respuestas.map(function (respuesta) {
          return respuesta.status;
        }),
      ).toEqual([200, 200, 200]);
      expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
    });
  });

  describe('sesiones existentes', function () {
    it.each([
      ['get', PERFIL],
      ['get', '/api/seguridad/sesiones'],
      ['get', '/api/seguridad/mfa'],
      ['post', '/api/seguridad/sesiones/cerrar-otras'],
      ['post', '/api/ventas/pedidos/por-cliente'],
    ] as const)(
      'una sesión abierta sin aceptaciones no autoriza %s %s y queda cerrada',
      async function (metodo, ruta) {
        const cuenta = await crearCuenta(a);
        const sesion = await sesionSinAceptar(cuenta);
        const respuesta = await peticionCentral(app, metodo, ruta, sesion).expect(401);
        expect((respuesta.body as { message: string }).message).toBe(
          MENSAJE_SESION_SIN_ACEPTACIONES,
        );
        expect(await sesionesDe(cuenta)).toEqual([{ abierta: false, mfa: true }]);

        await entrar(cuenta, ACEPTACIONES_E2E).expect(200);
        await peticionCentral(app, 'get', PERFIL, sesion).expect(401);
      },
    );

    it('al cambiar la versión vigente, la sesión que ya estaba abierta deja de autorizar', async function () {
      const cuenta = await crearCuenta(a);
      const sesion = sesionDe(await entrar(cuenta, ACEPTACIONES_E2E).expect(200), cuenta);
      await peticionCentral(app, 'get', PERFIL, sesion).expect(200);
      cambiarTerminos('terminos-de-prueba-nuevos');
      await peticionCentral(app, 'get', PERFIL, sesion).expect(401);
      expect(await sesionesDe(cuenta)).toEqual([{ abierta: false, mfa: false }]);
    });
  });

  describe('cuentas con MFA', function () {
    it('en el enrolamiento, confirmar el factor sin aceptar no lo guarda ni abre sesión', async function () {
      const cuenta = await crearCuenta(a, 'dueno');
      const { token } = await pendienteMfa(cuenta);
      const estado = await enIngreso('get', '', token).expect(200);
      expect(
        (estado.body as { aceptaciones: TextoLegal[] }).aceptaciones.map(function (texto) {
          return `${texto.finalidad}:${texto.version}`;
        }),
      ).toEqual([TERMINOS, AVISO]);
      const registro = await enIngreso('post', '/totp', token).expect(200);
      const secreto = (registro.body as { secreto: string }).secreto;
      const codigo = codigoTotp(secreto, pasoDeTiempo(Date.now()));

      const directa = await enIngreso('post', '/totp/confirmar', token)
        .send({ codigo })
        .expect(409);
      expect(textosDe(directa)).toEqual([TERMINOS, AVISO]);
      expect(directa.headers['set-cookie']).toBeUndefined();
      await enIngreso('post', '/totp/confirmar', token)
        .send({ codigo: 'no-sirve', aceptaciones: ACEPTACIONES_E2E })
        .expect(400);
      await peticionCentral(app, 'get', PERFIL).set(ENCABEZADO_MFA, token).expect(401);
      expect(await aceptaciones(cuenta)).toEqual([]);
      expect(await sesionesDe(cuenta)).toEqual([]);

      const confirmada = await enIngreso('post', '/totp/confirmar', token)
        .send({ codigo, aceptaciones: ACEPTACIONES_E2E })
        .expect(200);
      expect((confirmada.body as RespuestaAccesoMfa).codigosRecuperacion).toHaveLength(10);
      await peticionCentral(app, 'get', PERFIL, sesionDe(confirmada, cuenta)).expect(200);
      expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
      expect(await sesionesDe(cuenta)).toEqual([{ abierta: true, mfa: true }]);
    });

    it('con las versiones vigentes verifica el factor sin volver a pedirlas', async function () {
      const cuenta = await crearCuenta(a, 'dueno');
      const { codigos } = await enrolada(cuenta);
      const { token } = await pendienteMfa(cuenta);
      const estado = await enIngreso('get', '', token).expect(200);
      expect((estado.body as { aceptaciones: TextoLegal[] }).aceptaciones).toEqual([]);
      await enIngreso('post', '/recuperacion', token).send({ codigo: codigos[0] }).expect(200);
      expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
    });

    it('si los textos cambian con el MFA pendiente, no gasta el código y exige el texto nuevo', async function () {
      const cuenta = await crearCuenta(a, 'administrador_tienda');
      const { codigos, sesion } = await enrolada(cuenta);
      const { token } = await pendienteMfa(cuenta);
      cambiarTerminos('terminos-de-prueba-nuevos');
      await peticionCentral(app, 'get', PERFIL, sesion).expect(401);

      const directa = await enIngreso('post', '/recuperacion', token)
        .send({ codigo: codigos[0] })
        .expect(409);
      expect(textosDe(directa)).toEqual(['terminos:terminos-de-prueba-nuevos']);
      const { rows } = await poolPropietario().query(
        'SELECT 1 FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1 AND usado_en IS NOT NULL',
        [cuenta.id],
      );
      expect(rows).toHaveLength(0);

      const verificada = await enIngreso('post', '/recuperacion', token)
        .send({ codigo: codigos[0], aceptaciones: { terminos: 'terminos-de-prueba-nuevos' } })
        .expect(200);
      await peticionCentral(app, 'get', PERFIL, sesionDe(verificada, cuenta)).expect(200);
      expect(await versiones(cuenta)).toEqual([
        TERMINOS,
        AVISO,
        'terminos:terminos-de-prueba-nuevos',
      ]);
    });

    it('el ingreso que abre un restablecimiento también exige aceptar', async function () {
      const cuenta = await crearCuenta(a, 'dueno');
      const enlace = await emitirEnlace(cuenta, 'restablecimiento_contrasena');
      const restablecida = await peticionCentral(
        app,
        'post',
        '/api/seguridad/restablecimiento/completar',
      )
        .send({ codigoEmpresa: a.codigo, token: enlace, contrasena: CLAVE_NUEVA })
        .expect(200);
      const { token } = (restablecida.body as { mfa: IngresoMfaPendiente }).mfa;
      const registro = await enIngreso('post', '/totp', token).expect(200);
      const codigo = codigoTotp(
        (registro.body as { secreto: string }).secreto,
        pasoDeTiempo(Date.now()),
      );
      await enIngreso('post', '/totp/confirmar', token).send({ codigo }).expect(409);
      expect(await sesionesDe(cuenta)).toEqual([]);
      await enIngreso('post', '/totp/confirmar', token)
        .send({ codigo, aceptaciones: ACEPTACIONES_E2E })
        .expect(200);
      expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
    });
  });

  it('quien aceptó en la invitación entra después sin que se le vuelva a pedir', async function () {
    const cuenta = await crearCuenta(a, 'encargada', undefined, false);
    const token = await emitirEnlace(cuenta, 'migracion_cuenta');
    await peticionCentral(app, 'post', '/api/seguridad/activacion')
      .send(datosActivacion({ codigoEmpresa: a.codigo, token }, CLAVE_NUEVA))
      .expect(200);
    await entrar(cuenta, undefined, CLAVE_NUEVA).expect(200);
    expect(await versiones(cuenta)).toEqual([TERMINOS, AVISO]);
  });

  it('sin textos configurados responde 503 y no deja entrar ni usar una sesión abierta', async function () {
    const cuenta = await crearCuenta(a);
    const sesion = sesionDe(await entrar(cuenta, ACEPTACIONES_E2E).expect(200), cuenta);
    configurarTextos(null);
    const respuesta = await entrar(cuenta, ACEPTACIONES_E2E).expect(503);
    expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ACCESO_SIN_TEXTOS);
    await peticionCentral(app, 'get', PERFIL, sesion).expect(503);
    expect(await sesionesDe(cuenta)).toEqual([{ abierta: true, mfa: false }]);
  });

  it('el token del inicio heredado no abre el panel en el origen central', async function () {
    const cuenta = await crearCuenta(a);
    const heredado = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', hostDeEmpresa(a.codigo))
      .send({ telefono: cuenta.telefono, contrasena: CLAVE })
      .expect(200);
    const token = (heredado.body as { tokenAcceso: string }).tokenAcceso;
    const sinCabecera = await peticionCentral(app, 'get', PERFIL).set(
      'Authorization',
      `Bearer ${token}`,
    );
    expect(sinCabecera.status).toBeGreaterThanOrEqual(400);
    await peticionCentral(app, 'get', PERFIL)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Almacenity-Empresa', a.codigo)
      .expect(401);
    expect(await aceptaciones(cuenta)).toEqual([]);
  });
});
