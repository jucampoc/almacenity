import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaEntradaCentral, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { hashDeClave } from './../src/plataforma/limites/almacen-limites-postgresql';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { MENSAJE_ENTRADA_INVALIDA } from './../src/seguridad/entrada/entrada-central.service';
import {
  LimitesCuentasService,
  MENSAJE_LIMITES_SIN_CONFIGURAR,
} from './../src/seguridad/limites-cuentas/limites-cuentas.service';
import { claveDeCuentas } from './../src/seguridad/limites-cuentas/reglas-limites-cuentas';
import {
  CODIGO_MAXIMO_SESIONES,
  MENSAJE_MAXIMO_SESIONES,
} from './../src/seguridad/sesiones/mensajes-sesiones';
import { ACEPTACIONES_E2E, borrarAceptacionesE2e } from './cuentas-e2e';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_CENTRAL_E2E, ORIGEN_CENTRAL_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990133';
const COOKIE = '__Host-almacenity_sesion_';
const CABECERA = 'x-almacenity-empresa';
const RUTA = '/api/seguridad/entrada';
const CLAVE = 'clave-entrada-e2e-1';
const UMBRALES = {
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '1000',
};

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function cookieDe(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  expect(cabecera).toHaveLength(1);
  return (cabecera as string[])[0];
}

function parDe(cookie: string): string {
  return cookie.split(';')[0];
}

async function sesionesAbiertas(usuarioId: number): Promise<number> {
  const { rows } = await poolPropietario().query<{ total: number }>(
    'SELECT count(*)::int AS total FROM sesiones_cuenta WHERE usuario_id = $1 AND cerrada_en IS NULL',
    [usuarioId],
  );
  return rows[0].total;
}

async function hashDe(usuarioId: number): Promise<string> {
  const { rows } = await poolPropietario().query<{ hash: string }>(
    'SELECT contrasena_hash AS hash FROM usuarios WHERE id = $1',
    [usuarioId],
  );
  return rows[0].hash;
}

describe('Inicio de sesión central (e2e)', function () {
  let app: NestExpressApplication;
  let hashArgon: string;
  let telefonos = 0;
  const creadas: number[] = [];
  const empresas: Record<'a' | 'b', { id: number; codigo: string }> = {
    a: { id: 0, codigo: '' },
    b: { id: 0, codigo: '' },
  };
  const previas: Record<string, string | undefined> = {};

  async function crearEmpresa(): Promise<{ id: number; codigo: string }> {
    const codigo = `entrada-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number; codigo_empresa: string }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de entrada', $1, $1, now()) RETURNING id, codigo_empresa`,
      [codigo],
    );
    creadas.push(rows[0].id);
    expect(rows[0].codigo_empresa).toBe(codigo);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    empresaId: number,
    opciones: {
      correo?: string;
      verificado?: boolean;
      contrasenaHash?: string;
      activo?: boolean;
    } = {},
  ): Promise<{ id: number; correo: string; telefono: string }> {
    telefonos += 1;
    const telefono = `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`;
    const correo = opciones.correo ?? `cuenta.${sufijo()}@prueba.co`;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta de entrada e2e',
        telefono,
        correo,
        activo: opciones.activo ?? true,
        ...(await asignacionDeRol('encargada', empresaId)),
        contrasenaHash: opciones.contrasenaHash ?? hashArgon,
      },
    });
    if (opciones.verificado !== false) {
      await poolPropietario().query(
        'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
        [usuario.id],
      );
    }
    return { id: usuario.id, correo, telefono };
  }

  function entrar(
    datos: { codigoEmpresa: string; correo: string; contrasena: string },
    opciones: { cookies?: string[]; origen?: string | null; host?: string } = {},
  ) {
    let solicitud = request(app.getHttpServer())
      .post(RUTA)
      .set('Host', opciones.host ?? HOST_CENTRAL_E2E);
    const origen = opciones.origen === undefined ? ORIGEN_CENTRAL_E2E : opciones.origen;
    if (origen) {
      solicitud = solicitud.set('Origin', origen);
    }
    if (opciones.cookies && opciones.cookies.length > 0) {
      solicitud = solicitud.set('Cookie', opciones.cookies.join('; '));
    }
    return solicitud.send({ aceptaciones: ACEPTACIONES_E2E, ...datos });
  }

  function pedir(
    metodo: 'get' | 'post',
    ruta: string,
    codigo: string | null,
    cookies: string[],
    autorizacion?: string,
  ) {
    let solicitud = request(app.getHttpServer())
      [metodo](ruta)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E);
    if (codigo) {
      solicitud = solicitud.set(CABECERA, codigo);
    }
    if (cookies.length > 0) {
      solicitud = solicitud.set('Cookie', cookies.join('; '));
    }
    if (autorizacion) {
      solicitud = solicitud.set('Authorization', `Bearer ${autorizacion}`);
    }
    return solicitud;
  }

  async function iniciada(codigo: string, correo: string, contrasena = CLAVE) {
    const respuesta = await entrar({ codigoEmpresa: codigo, correo, contrasena }).expect(200);
    return { cuerpo: respuesta.body as RespuestaEntradaCentral, cookie: cookieDe(respuesta) };
  }

  async function limpiarCuentas() {
    await poolPropietario().query(
      `DELETE FROM sesiones_cuenta WHERE usuario_id IN
         (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
      [`${PREFIJO_TELEFONO}%`],
    );
    await borrarAceptacionesE2e(PREFIJO_TELEFONO);
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
    });
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries({
      ...UMBRALES,
      LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
    })) {
      previas[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hashArgon = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    await limpiarCuentas();
    empresas.a = await crearEmpresa();
    empresas.b = await crearEmpresa();
  });

  afterAll(async function () {
    for (const [variable, valor] of Object.entries(previas)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await poolPropietario().query('DELETE FROM limites_plataforma');
    await limpiarCuentas();
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('autenticación', function () {
    it('crea una sesión revocable y devuelve el código y la cookie __Host- de esa empresa', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const respuesta = await entrar({
        codigoEmpresa: ` ${empresas.a.codigo.toUpperCase()} `,
        correo: `  ${cuenta.correo.toUpperCase()} `,
        contrasena: CLAVE,
      }).expect(200);
      const cuerpo = respuesta.body as RespuestaEntradaCentral;
      expect(cuerpo.codigoEmpresa).toBe(empresas.a.codigo);
      expect(Object.keys(cuerpo).sort()).toEqual(['codigoEmpresa', 'venceEn']);
      const cookie = cookieDe(respuesta);
      expect(cookie).toMatch(
        new RegExp(
          `^${COOKIE}${empresas.a.codigo}=[A-Za-z0-9_-]+; Path=/; HttpOnly; SameSite=Lax; Max-Age=43(19\\d|200); Secure$`,
        ),
      );
      expect(cookie).not.toMatch(/Domain=/i);
      expect(JSON.stringify(respuesta.body)).not.toContain(parDe(cookie).split('=')[1]);
      expect(await sesionesAbiertas(cuenta.id)).toBe(1);
      const perfil = await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(cookie),
      ]).expect(200);
      expect((perfil.body as { id: number }).id).toBe(cuenta.id);
    });

    it('responde el mismo 401 genérico para código, empresa, cuenta, contraseña y correo no verificado', async function () {
      const verificada = await crearCuenta(empresas.a.id);
      const sinVerificar = await crearCuenta(empresas.a.id, { verificado: false });
      const inactiva = await crearCuenta(empresas.a.id, { activo: false });
      const deOtra = await crearCuenta(empresas.b.id);
      const suspendida = await crearEmpresa();
      const enSuspendida = await crearCuenta(suspendida.id);
      await poolPropietario().query(
        `UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
         WHERE id = $1`,
        [suspendida.id],
      );
      const casos = [
        { codigoEmpresa: 'no-existe-nunca', correo: verificada.correo, contrasena: CLAVE },
        { codigoEmpresa: 'Código inválido!', correo: verificada.correo, contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: 'nadie@prueba.co', contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: verificada.correo, contrasena: 'otra-clave' },
        { codigoEmpresa: empresas.a.codigo, correo: sinVerificar.correo, contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: inactiva.correo, contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: deOtra.correo, contrasena: CLAVE },
        { codigoEmpresa: suspendida.codigo, correo: enSuspendida.correo, contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: verificada.telefono, contrasena: CLAVE },
        { codigoEmpresa: empresas.a.codigo, correo: empresas.a.codigo, contrasena: CLAVE },
      ];
      const cuerpos = new Set<string>();
      for (const caso of casos) {
        const respuesta = await entrar(caso).expect(401);
        expect(respuesta.headers['set-cookie']).toBeUndefined();
        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ENTRADA_INVALIDA);
        cuerpos.add(JSON.stringify(respuesta.body));
      }
      expect(cuerpos.size).toBe(1);
      for (const id of [verificada.id, sinVerificar.id, inactiva.id, deOtra.id, enSuspendida.id]) {
        expect(await sesionesAbiertas(id)).toBe(0);
      }
    });

    it('el mismo correo en dos empresas son cuentas distintas, cada una con su contraseña', async function () {
      const correo = `compartido.${sufijo()}@prueba.co`;
      const enA = await crearCuenta(empresas.a.id, { correo });
      const enB = await crearCuenta(empresas.b.id, {
        correo,
        contrasenaHash: await hashearContrasenaCuenta('clave-de-b-e2e'),
      });
      await entrar({ codigoEmpresa: empresas.b.codigo, correo, contrasena: CLAVE }).expect(401);
      const sesionA = await iniciada(empresas.a.codigo, correo);
      const sesionB = await iniciada(empresas.b.codigo, correo, 'clave-de-b-e2e');
      expect(sesionA.cuerpo.codigoEmpresa).toBe(empresas.a.codigo);
      expect(sesionB.cuerpo.codigoEmpresa).toBe(empresas.b.codigo);
      const ambas = [parDe(sesionA.cookie), parDe(sesionB.cookie)];
      const perfilA = await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, ambas).expect(
        200,
      );
      const perfilB = await pedir('get', '/api/seguridad/perfil', empresas.b.codigo, ambas).expect(
        200,
      );
      expect((perfilA.body as { id: number }).id).toBe(enA.id);
      expect((perfilB.body as { id: number }).id).toBe(enB.id);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(sesionB.cookie),
      ]).expect(401);
      await pedir('get', '/api/seguridad/perfil', empresas.b.codigo, [
        `${COOKIE}${empresas.b.codigo}=${parDe(sesionA.cookie).split('=')[1]}`,
      ]).expect(401);
      const consulta = await pedir(
        'get',
        `/api/seguridad/perfil?empresaId=${empresas.b.id}`,
        empresas.a.codigo,
        ambas,
      ).expect(200);
      expect((consulta.body as { id: number }).id).toBe(enA.id);
    });

    it('rehashea bcrypt a Argon2id al entrar y el inicio de sesión heredado sigue funcionando', async function () {
      const heredado = await hash(CLAVE, 4);
      const cuenta = await crearCuenta(empresas.a.id, { contrasenaHash: heredado });
      const { cookie } = await iniciada(empresas.a.codigo, cuenta.correo);
      const nuevo = await hashDe(cuenta.id);
      expect(nuevo).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [parDe(cookie)]).expect(200);
      const heredadaRespuesta = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa(empresas.a.codigo))
        .send({ telefono: cuenta.telefono, contrasena: CLAVE })
        .expect(200);
      expect((heredadaRespuesta.body as RespuestaInicioSesion).tokenAcceso).toEqual(
        expect.any(String),
      );
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa(empresas.a.codigo))
        .send({ telefono: cuenta.telefono, contrasena: 'otra-clave' })
        .expect(401);
      await iniciada(empresas.a.codigo, cuenta.correo);
      expect(await hashDe(cuenta.id)).toBe(nuevo);
    });

    it('no admite teléfono, subdominio ni otro host u origen', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      await entrar(
        { codigoEmpresa: empresas.a.codigo, correo: cuenta.correo, contrasena: CLAVE },
        { host: hostDeEmpresa(empresas.a.codigo) },
      ).expect(404);
      await entrar(
        { codigoEmpresa: empresas.a.codigo, correo: cuenta.correo, contrasena: CLAVE },
        { origen: null },
      ).expect(403);
      await entrar(
        { codigoEmpresa: empresas.a.codigo, correo: cuenta.correo, contrasena: CLAVE },
        { origen: 'https://otro.prueba' },
      ).expect(403);
      await request(app.getHttpServer())
        .post(RUTA)
        .set('Host', HOST_CENTRAL_E2E)
        .set('Origin', ORIGEN_CENTRAL_E2E)
        .send({ codigoEmpresa: empresas.a.codigo, telefono: cuenta.telefono, contrasena: CLAVE })
        .expect(400);
      expect(await sesionesAbiertas(cuenta.id)).toBe(0);
    });
  });

  describe('sesión y pestañas', function () {
    it('el encabezado solo elige la cookie: sin cookie o con token heredado no autoriza', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const heredada = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa(empresas.a.codigo))
        .send({ telefono: cuenta.telefono, contrasena: CLAVE })
        .expect(200);
      const token = (heredada.body as RespuestaInicioSesion).tokenAcceso;
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, []).expect(401);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [], token).expect(401);
      await pedir('get', '/api/seguridad/perfil', null, [], token).expect(401);
    });

    it('aplica los permisos del rol en cada solicitud con la cookie', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const { cookie } = await iniciada(empresas.a.codigo, cuenta.correo);
      await pedir('get', '/api/inventario/productos', empresas.a.codigo, [parDe(cookie)]).expect(
        200,
      );
      await pedir('get', '/api/seguridad/roles', empresas.a.codigo, [parDe(cookie)]).expect(403);
      await pedir('get', '/api/seguridad/sesiones', empresas.a.codigo, [parDe(cookie)]).expect(200);
    });

    it('al entrar de nuevo en la misma empresa cierra la sesión anterior de ese navegador', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const primera = await iniciada(empresas.a.codigo, cuenta.correo);
      const segunda = await entrar(
        { codigoEmpresa: empresas.a.codigo, correo: cuenta.correo, contrasena: CLAVE },
        { cookies: [parDe(primera.cookie)] },
      ).expect(200);
      expect(await sesionesAbiertas(cuenta.id)).toBe(1);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(primera.cookie),
      ]).expect(401);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(cookieDe(segunda)),
      ]).expect(200);
    });

    it('rechaza la sexta sesión con la explicación para cerrar una desde «Mis sesiones»', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const abiertas: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        abiertas.push(parDe((await iniciada(empresas.a.codigo, cuenta.correo)).cookie));
      }
      const sexta = await entrar({
        codigoEmpresa: empresas.a.codigo,
        correo: cuenta.correo,
        contrasena: CLAVE,
      }).expect(409);
      expect(sexta.body).toEqual(
        expect.objectContaining({
          codigo: CODIGO_MAXIMO_SESIONES,
          message: MENSAJE_MAXIMO_SESIONES,
        }),
      );
      expect(sexta.headers['set-cookie']).toBeUndefined();
      expect(await sesionesAbiertas(cuenta.id)).toBe(5);
      await pedir('post', '/api/seguridad/sesiones/cerrar-otras', empresas.a.codigo, [
        abiertas[0],
      ]).expect(200);
      await iniciada(empresas.a.codigo, cuenta.correo);
      expect(await sesionesAbiertas(cuenta.id)).toBe(2);
    });

    it('revoca las sesiones al cambiar la contraseña o desactivar la cuenta, y al cerrar la actual', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const primera = await iniciada(empresas.a.codigo, cuenta.correo);
      await poolPropietario().query('UPDATE usuarios SET contrasena_hash = $2 WHERE id = $1', [
        cuenta.id,
        await hashearContrasenaCuenta('clave-nueva-e2e'),
      ]);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(primera.cookie),
      ]).expect(401);
      const segunda = await iniciada(empresas.a.codigo, cuenta.correo, 'clave-nueva-e2e');
      await pedir('post', '/api/seguridad/sesiones/cerrar-actual', empresas.a.codigo, [
        parDe(segunda.cookie),
      ]).expect(204);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(segunda.cookie),
      ]).expect(401);
      const tercera = await iniciada(empresas.a.codigo, cuenta.correo, 'clave-nueva-e2e');
      await poolPropietario().query('UPDATE usuarios SET activo = false WHERE id = $1', [
        cuenta.id,
      ]);
      await pedir('get', '/api/seguridad/perfil', empresas.a.codigo, [
        parDe(tercera.cookie),
      ]).expect(401);
      expect(await sesionesAbiertas(cuenta.id)).toBe(0);
    });

    it('una empresa suspendida después de entrar aplica la suspensión en cada solicitud', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await crearCuenta(empresa.id);
      const { cookie } = await iniciada(empresa.codigo, cuenta.correo);
      await pedir('get', '/api/inventario/productos', empresa.codigo, [parDe(cookie)]).expect(200);
      await poolPropietario().query(
        `UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
         WHERE id = $1`,
        [empresa.id],
      );
      await pedir('get', '/api/inventario/productos', empresa.codigo, [parDe(cookie)]).expect(403);
    });
  });

  describe('límites', function () {
    it('cuenta los fallos en PostgreSQL y bloquea la cuenta al quinto, sin revelar si existe', async function () {
      const cuenta = await crearCuenta(empresas.a.id);
      const limites = app.get(LimitesCuentasService);
      const datos = { codigoEmpresa: empresas.a.codigo, correo: cuenta.correo, contrasena: 'mal' };
      await entrar(datos).expect(401);
      const { rows } = await poolPropietario().query<{ fallos: number }>(
        'SELECT fallos FROM limites_plataforma WHERE clave_hash = $1',
        [
          hashDeClave(
            claveDeCuentas('inicio_sesion', 'cuenta', `${empresas.a.codigo}:${cuenta.correo}`),
          ),
        ],
      );
      expect(rows[0]?.fallos).toBe(1);
      const intento = {
        operacion: 'inicio_sesion' as const,
        ip: '::ffff:127.0.0.1',
        empresa: empresas.a.codigo,
        correo: cuenta.correo,
      };
      for (let i = 0; i < 4; i += 1) {
        await limites.registrarFallo(intento);
      }
      const bloqueada = await entrar({ ...datos, contrasena: CLAVE }).expect(429);
      const inexistente = `nadie.${sufijo()}@prueba.co`;
      for (let i = 0; i < 5; i += 1) {
        await limites.registrarFallo({ ...intento, correo: inexistente });
      }
      const bloqueadaInexistente = await entrar({ ...datos, correo: inexistente }).expect(429);
      expect((bloqueada.body as { message: string }).message).toMatch(/intent/i);
      expect(Object.keys(bloqueadaInexistente.body as object).sort()).toEqual(
        Object.keys(bloqueada.body as object).sort(),
      );
      expect(await sesionesAbiertas(cuenta.id)).toBe(0);
      const otra = await crearCuenta(empresas.a.id);
      await iniciada(empresas.a.codigo, otra.correo);
    });
  });
});

describe('Inicio de sesión central sin umbrales configurados (e2e)', function () {
  let app: NestExpressApplication;
  const previas: Record<string, string | undefined> = {};

  beforeAll(async function () {
    for (const variable of Object.keys(UMBRALES)) {
      previas[variable] = process.env[variable];
      delete process.env[variable];
    }
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    for (const [variable, valor] of Object.entries(previas)) {
      if (valor !== undefined) {
        process.env[variable] = valor;
      }
    }
    await app.close();
  });

  it('no habilita el inicio de sesión: responde 503 sin consultar cuentas ni crear sesiones', async function () {
    const respuesta = await request(app.getHttpServer())
      .post(RUTA)
      .set('Host', HOST_CENTRAL_E2E)
      .set('Origin', ORIGEN_CENTRAL_E2E)
      .send({ codigoEmpresa: 'principal', correo: 'alguien@prueba.co', contrasena: 'clave' })
      .expect(503);
    expect((respuesta.body as { message: string }).message).toBe(MENSAJE_LIMITES_SIN_CONFIGURAR);
    expect(respuesta.headers['set-cookie']).toBeUndefined();
  });
});
