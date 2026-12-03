import 'dotenv/config';
import { request as solicitudHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CODIGO_EMPRESA_SUSPENDIDA, type RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { CLAVE_PUBLICO } from './../src/comun/decoradores/publico.decorator';
import { CLAVE_SESION_CUENTA } from './../src/comun/decoradores/sesion-cuenta.decorator';
import { CLAVE_RUTA_PLATAFORMA } from './../src/comun/decoradores/plataforma.decorator';
import { PREFIJO_API, configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  CONTRASENA_EMPRESA_B,
  HOST_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type RolEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { hostDeEmpresa } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const HOST_A = hostDeEmpresa('principal');
const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const TELEFONO_DUENO_A = process.env.SEMILLA_DUENO_TELEFONO as string;
const RUTA_TIEMPO_REAL = 'GET /api/tiempo-real/eventos';
const BLOQUEADOS: RolEmpresaB[] = ['encargada', 'empacador', 'distribuidor', 'cliente'];

interface RutaPrivada {
  metodo: string;
  ruta: string;
}

function rutas(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor as string[];
  }
  return typeof valor === 'string' ? [valor] : [''];
}

function unir(...partes: string[]): string {
  const ruta = `/${partes.join('/')}`.replace(/\/+/g, '/').replace(/\/$/, '');
  return ruta || '/';
}

function rutasPrivadas(app: NestExpressApplication): RutaPrivada[] {
  const descubrimiento = app.get(DiscoveryService);
  const escaner = app.get(MetadataScanner);
  const resultado = new Map<string, RutaPrivada>();
  for (const envoltorio of descubrimiento.getControllers()) {
    const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
    if (!clase || Reflect.getMetadata(CLAVE_RUTA_PLATAFORMA, clase)) {
      continue;
    }
    const prototipo = clase.prototype as Record<string, unknown>;
    for (const base of rutas(Reflect.getMetadata(PATH_METADATA, clase))) {
      for (const nombre of escaner.getAllMethodNames(prototipo)) {
        const manejador = prototipo[nombre] as object;
        const metodo = Reflect.getMetadata(METHOD_METADATA, manejador) as RequestMethod | undefined;
        if (
          metodo === undefined ||
          Reflect.getMetadata(CLAVE_PUBLICO, manejador) ||
          Reflect.getMetadata(CLAVE_PUBLICO, clase) ||
          Reflect.getMetadata(CLAVE_SESION_CUENTA, manejador) ||
          Reflect.getMetadata(CLAVE_SESION_CUENTA, clase) ||
          Reflect.getMetadata(CLAVE_RUTA_PLATAFORMA, manejador)
        ) {
          continue;
        }
        for (const ruta of rutas(Reflect.getMetadata(PATH_METADATA, manejador))) {
          const completa = unir(PREFIJO_API, base, ruta);
          const clave = `${RequestMethod[metodo]} ${completa}`;
          resultado.set(clave, {
            metodo: RequestMethod[metodo],
            ruta: completa.replace(/:[A-Za-z]+/g, '1'),
          });
        }
      }
    }
  }
  return [...resultado.entries()]
    .sort(function (a, b) {
      return a[0].localeCompare(b[0]);
    })
    .map(function ([, valor]) {
      return valor;
    });
}

describe('Empresa suspendida en las rutas privadas y el inicio de sesión (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let puerto: number;
  let privadas: RutaPrivada[];
  const tokensB = {} as Record<RolEmpresaB, string>;
  let tokenA: string;

  function entrar(telefono: string, contrasena: string, host: string) {
    return request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', host)
      .send({ telefono, contrasena });
  }

  function peticion(metodo: string, ruta: string, token: string, host: string) {
    const llamada = request(app.getHttpServer());
    const tipo = metodo.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    return llamada[tipo](ruta).set('Host', host).set('Authorization', `Bearer ${token}`).send({});
  }

  async function cambiarEstadoB(estado: 'activa' | 'suspendida') {
    await poolPropietario().query(
      `UPDATE empresas SET estado_operativo = $2, version_estado = version_estado + 1
       WHERE id = $1 AND estado_operativo <> $2`,
      [semilla.empresaId, estado],
    );
  }

  function estadoTiempoReal(token: string, host: string): Promise<number> {
    return new Promise(function (resolver, rechazar) {
      const solicitud = solicitudHttp(
        {
          host: '127.0.0.1',
          port: puerto,
          path: '/api/tiempo-real/eventos',
          headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}`, Host: host },
        },
        function (respuesta) {
          resolver(respuesta.statusCode ?? 0);
          solicitud.destroy();
        },
      );
      solicitud.on('error', function (error: NodeJS.ErrnoException) {
        if (error.code !== 'ECONNRESET') {
          rechazar(error);
        }
      });
      solicitud.end();
    });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.listen(0, '127.0.0.1');
    puerto = (app.getHttpServer().address() as AddressInfo).port;
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    for (const rol of Object.keys(semilla.usuarios) as RolEmpresaB[]) {
      const respuesta = await entrar(
        semilla.usuarios[rol].telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      ).expect(200);
      tokensB[rol] = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
    }
    tokenA = (
      (await entrar(TELEFONO_DUENO_A, CONTRASENA_A, HOST_A).expect(200))
        .body as RespuestaInicioSesion
    ).tokenAcceso;
    privadas = rutasPrivadas(app);
  });

  afterEach(async function () {
    await cambiarEstadoB('activa');
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('descubre las rutas privadas fuera de plataforma, con lecturas y escrituras', function () {
    expect(privadas.length).toBeGreaterThan(50);
    expect(
      privadas.some(function (ruta) {
        return ruta.metodo === 'GET';
      }),
    ).toBe(true);
    expect(
      privadas.some(function (ruta) {
        return ruta.metodo !== 'GET';
      }),
    ).toBe(true);
  });

  it('con B suspendida, el dueño lee y cada escritura responde 403 EMPRESA_SUSPENDIDA', async function () {
    await cambiarEstadoB('suspendida');
    const lecturasBloqueadas: string[] = [];
    const escriturasPermitidas: string[] = [];
    for (const ruta of privadas) {
      if (`${ruta.metodo} ${ruta.ruta}` === RUTA_TIEMPO_REAL) {
        continue;
      }
      const respuesta = await peticion(ruta.metodo, ruta.ruta, tokensB.dueno, HOST_EMPRESA_B);
      const codigo = (respuesta.body as { codigo?: string }).codigo;
      if (ruta.metodo === 'GET' && codigo === CODIGO_EMPRESA_SUSPENDIDA) {
        lecturasBloqueadas.push(`${ruta.metodo} ${ruta.ruta}`);
      }
      if (
        ruta.metodo !== 'GET' &&
        (respuesta.status !== 403 || codigo !== CODIGO_EMPRESA_SUSPENDIDA)
      ) {
        escriturasPermitidas.push(`${ruta.metodo} ${ruta.ruta} → ${respuesta.status}`);
      }
    }
    expect(lecturasBloqueadas).toEqual([]);
    expect(escriturasPermitidas).toEqual([]);
    await peticion('GET', '/api/seguridad/perfil', tokensB.dueno, HOST_EMPRESA_B).expect(200);
    expect(await estadoTiempoReal(tokensB.dueno, HOST_EMPRESA_B)).toBe(200);
  });

  it('con B suspendida, empleados y clientes reciben 403 EMPRESA_SUSPENDIDA en toda ruta privada', async function () {
    await cambiarEstadoB('suspendida');
    const permitidas: string[] = [];
    for (const rol of BLOQUEADOS) {
      for (const ruta of privadas) {
        const respuesta = await peticion(ruta.metodo, ruta.ruta, tokensB[rol], HOST_EMPRESA_B);
        if (
          respuesta.status !== 403 ||
          (respuesta.body as { codigo?: string }).codigo !== CODIGO_EMPRESA_SUSPENDIDA
        ) {
          permitidas.push(`${rol}: ${ruta.metodo} ${ruta.ruta} → ${respuesta.status}`);
        }
      }
    }
    expect(permitidas).toEqual([]);
  });

  it('inicio de sesión con B suspendida: credenciales incorrectas reciben el mismo error genérico', async function () {
    const casos = [
      [semilla.usuarios.encargada.telefono, 'contrasena-incorrecta'],
      [semilla.usuarios.dueno.telefono, 'contrasena-incorrecta'],
      ['3990098999', CONTRASENA_EMPRESA_B],
    ];
    const activa: unknown[] = [];
    for (const [telefono, contrasena] of casos) {
      const respuesta = await entrar(telefono, contrasena, HOST_EMPRESA_B).expect(401);
      activa.push(respuesta.body);
    }
    await cambiarEstadoB('suspendida');
    const suspendida: unknown[] = [];
    for (const [telefono, contrasena] of casos) {
      const respuesta = await entrar(telefono, contrasena, HOST_EMPRESA_B).expect(401);
      suspendida.push(respuesta.body);
    }
    expect(suspendida).toEqual(activa);
    expect(new Set(suspendida.map(String)).size).toBe(1);
  });

  it('con credenciales correctas, empleados y clientes reciben 403 EMPRESA_SUSPENDIDA sin token; el dueño entra', async function () {
    await cambiarEstadoB('suspendida');
    for (const rol of BLOQUEADOS) {
      const respuesta = await entrar(
        semilla.usuarios[rol].telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      ).expect(403);
      expect(respuesta.body).toEqual(
        expect.objectContaining({ codigo: CODIGO_EMPRESA_SUSPENDIDA }),
      );
      expect(respuesta.body).not.toHaveProperty('tokenAcceso');
    }
    const dueno = await entrar(
      semilla.usuarios.dueno.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    ).expect(200);
    const token = (dueno.body as RespuestaInicioSesion).tokenAcceso;
    const perfil = await peticion('GET', '/api/seguridad/perfil', token, HOST_EMPRESA_B).expect(
      200,
    );
    expect(perfil.body).toEqual(expect.objectContaining({ empresaSuspendida: true }));
    const escritura = await request(app.getHttpServer())
      .patch('/api/seguridad/perfil')
      .set('Host', HOST_EMPRESA_B)
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre: 'Cambio durante la suspensión' })
      .expect(403);
    expect((escritura.body as { codigo: string }).codigo).toBe(CODIGO_EMPRESA_SUSPENDIDA);
    const { rows } = await poolPropietario().query<{ nombre: string }>(
      'SELECT nombre FROM usuarios WHERE id = $1',
      [semilla.usuarios.dueno.id],
    );
    expect(rows[0].nombre).not.toBe('Cambio durante la suspensión');
  });

  it('el tiempo real de un empleado se rechaza con B suspendida', async function () {
    await cambiarEstadoB('suspendida');
    expect(await estadoTiempoReal(tokensB.encargada, HOST_EMPRESA_B)).toBe(403);
  });

  it('A no se ve afectada por la suspensión de B', async function () {
    await cambiarEstadoB('suspendida');
    await peticion('GET', '/api/seguridad/perfil', tokenA, HOST_A).expect(200);
    const escritura = await peticion('POST', '/api/inventario/cuartos', tokenA, HOST_A);
    expect(escritura.status).toBe(400);
    expect((escritura.body as { codigo?: string }).codigo).toBeUndefined();
    await entrar(TELEFONO_DUENO_A, CONTRASENA_A, HOST_A).expect(200);
  });

  it('la reactivación restablece el acceso en la siguiente solicitud', async function () {
    await cambiarEstadoB('suspendida');
    await peticion('GET', '/api/seguridad/perfil', tokensB.encargada, HOST_EMPRESA_B).expect(403);
    await cambiarEstadoB('activa');
    const perfil = await peticion(
      'GET',
      '/api/seguridad/perfil',
      tokensB.encargada,
      HOST_EMPRESA_B,
    ).expect(200);
    expect(perfil.body).toEqual(expect.objectContaining({ empresaSuspendida: false }));
    await entrar(semilla.usuarios.cliente.telefono, CONTRASENA_EMPRESA_B, HOST_EMPRESA_B).expect(
      200,
    );
    const escritura = await peticion(
      'POST',
      '/api/inventario/cuartos',
      tokensB.dueno,
      HOST_EMPRESA_B,
    );
    expect(escritura.status).toBe(400);
    expect((escritura.body as { codigo?: string }).codigo).toBeUndefined();
  });
});
