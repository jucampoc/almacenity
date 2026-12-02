import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { request as solicitudHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { DOMINIO_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990121';
const CONTRASENA = 'clave-subdominio-obligatorio-e2e';
const HOST_A = hostDeEmpresa('principal');
const RUTAS_PRIVADAS = [
  '/api/seguridad/perfil',
  '/api/inventario/productos',
  '/api/push/configuracion',
];

describe('Subdominio obligatorio en las rutas privadas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let token: string;
  let puerto: number;
  let otra: { id: number; subdominio: string } | null = null;

  function privada(ruta: string, host?: string) {
    const peticion = request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
    return host ? peticion.set('Host', host) : peticion;
  }

  function estadoTiempoReal(host?: string): Promise<number> {
    return new Promise(function (resolver, rechazar) {
      const solicitud = solicitudHttp(
        {
          host: '127.0.0.1',
          port: puerto,
          path: '/api/tiempo-real/eventos',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
            ...(host ? { Host: host } : {}),
          },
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

  async function crearOtraEmpresa() {
    const subdominio = `obligatorio-${randomBytes(4).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ('Otra empresa 15f', $1, now()) RETURNING id`,
      [subdominio],
    );
    otra = { id: rows[0].id, subdominio };
    return otra;
  }

  async function borrarOtraEmpresa() {
    if (otra) {
      await borrarEmpresasDePrueba([otra.id]);
      otra = null;
    }
  }

  async function totalEmpresas(): Promise<number> {
    const { rows } = await poolPropietario().query<{ total: number }>(
      'SELECT count(*)::int AS total FROM empresas',
    );
    return rows[0].total;
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.listen(0, '127.0.0.1');
    puerto = (app.getHttpServer().address() as AddressInfo).port;
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await prisma.usuario.create({
      data: {
        nombre: 'Dueño 15f',
        telefono: `${PREFIJO_TELEFONO}001`,
        ...(await asignacionDeRol('dueno')),
        contrasenaHash: await hash(CONTRASENA, 4),
      },
    });
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_A)
      .send({ telefono: `${PREFIJO_TELEFONO}001`, contrasena: CONTRASENA })
      .expect(200);
    token = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterEach(async function () {
    await borrarOtraEmpresa();
  });

  afterAll(async function () {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await app.close();
  });

  it('con una sola empresa, el token sigue sirviendo sin subdominio y en el suyo', async function () {
    expect(await totalEmpresas()).toBe(1);
    for (const ruta of RUTAS_PRIVADAS) {
      await privada(ruta).expect(200);
      await privada(ruta, HOST_A).expect(200);
    }
    expect(await estadoTiempoReal()).toBe(200);
  });

  it('con más de una empresa, el token sin subdominio se rechaza y en el suyo responde', async function () {
    await crearOtraEmpresa();
    for (const ruta of RUTAS_PRIVADAS) {
      const sinSubdominio = await privada(ruta).expect(401);
      expect(sinSubdominio.body).toEqual(
        expect.objectContaining({ message: 'La sesión no es válida o expiró' }),
      );
      await privada(ruta, '127.0.0.1').expect(401);
      await privada(ruta, 'otro-dominio.co').expect(401);
      await privada(ruta, HOST_A).expect(200);
    }
  });

  it('con más de una empresa, el subdominio de otra empresa, uno desconocido o la raíz responden 401', async function () {
    const empresa = await crearOtraEmpresa();
    for (const host of [
      hostDeEmpresa(empresa.subdominio),
      hostDeEmpresa('no-existe-15f'),
      DOMINIO_E2E,
      `a.b.${DOMINIO_E2E}`,
    ]) {
      await privada('/api/seguridad/perfil', host).expect(401);
    }
  });

  it('el tiempo real y push siguen la misma regla', async function () {
    await crearOtraEmpresa();
    expect(await estadoTiempoReal()).toBe(401);
    expect(await estadoTiempoReal(hostDeEmpresa(otra?.subdominio ?? ''))).toBe(401);
    expect(await estadoTiempoReal(HOST_A)).toBe(200);
    await privada('/api/push/configuracion').expect(401);
    await request(app.getHttpServer())
      .put('/api/push/suscripcion')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(401);
    await privada('/api/push/configuracion', HOST_A).expect(200);
  });

  it('EMPRESA_PUBLICA_LOCAL solo sirve a las rutas públicas', async function () {
    await crearOtraEmpresa();
    await request(app.getHttpServer()).get('/api/catalogo/categorias').expect(200);
    await privada('/api/seguridad/perfil').expect(401);
  });

  it('al volver a una sola empresa, el token sin subdominio vuelve a servir', async function () {
    await crearOtraEmpresa();
    await privada('/api/seguridad/perfil').expect(401);
    await borrarOtraEmpresa();
    await privada('/api/seguridad/perfil').expect(200);
  });
});
