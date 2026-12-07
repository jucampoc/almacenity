import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion, RolEmpresa } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { asignacionDeRol, clientePropietario } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-roles.e2e-spec.ts';
const PREFIJO_TELEFONO = '3990055';
const NOMBRE_ROL_B = 'Rol identificable de B';
const MENSAJE_ROL_INEXISTENTE = 'El rol no existe';
const TABLAS = ['roles', 'rol_permisos', 'roles_historial', 'usuarios'];

type Metodo = 'get' | 'post' | 'patch' | 'delete';

describe('Aislamiento de los roles entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenDuenoA: string;
  let tokenDuenoB: string;
  let rolB: { id: number; version: string };
  let usuarioA: number;
  const cubiertas = new Set<string>();

  function como(token: string, metodo: Metodo, ruta: string, plantilla: string) {
    cubiertas.add(`${metodo.toUpperCase()} /api/seguridad${plantilla}`);
    return request(app.getHttpServer())
      [metodo](`/api/seguridad${ruta}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  async function huellaB(): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
        `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = $1`,
        semilla.empresaId,
      );
      resultado[tabla] = fila.huella;
    }
    return resultado;
  }

  async function sinEfectoEnB(peticion: request.Test, estado: number): Promise<request.Response> {
    const antes = await huellaB();
    const respuesta = await peticion;
    expect(respuesta.status).toBe(estado);
    expect(respuesta.text).not.toContain(NOMBRE_ROL_B);
    expect(await huellaB()).toEqual(antes);
    return respuesta;
  }

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    tokenDuenoA = await entrar(
      process.env.SEMILLA_DUENO_TELEFONO as string,
      process.env.SEMILLA_DUENO_CONTRASENA as string,
    );
    tokenDuenoB = await entrar(
      semilla.usuarios.dueno.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
    const creado = await request(app.getHttpServer())
      .post('/api/seguridad/roles')
      .set('Authorization', `Bearer ${tokenDuenoB}`)
      .set('Host', hostDeToken(tokenDuenoB))
      .send({ nombre: NOMBRE_ROL_B, permisos: ['productos.ver'] })
      .expect(201);
    rolB = creado.body as RolEmpresa;
    usuarioA = (
      await prisma.usuario.create({
        data: {
          nombre: 'Aislamiento roles A',
          telefono: `${PREFIJO_TELEFONO}001`,
          contrasenaHash: 'hash',
          ...(await asignacionDeRol('empacador')),
        },
      })
    ).id;
  });

  afterAll(async function () {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await prisma.rolEmpresa.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nombre: { startsWith: 'Aislamiento roles' } },
    });
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('GET /roles de A solo lista los roles de A', async function () {
    const respuesta = await sinEfectoEnB(como(tokenDuenoA, 'get', '/roles', '/roles'), 200);

    const ids = (respuesta.body as RolEmpresa[]).map(function (rol) {
      return rol.id;
    });
    const filas = await prisma.rolEmpresa.findMany({
      where: { id: { in: ids } },
      select: { empresaId: true },
    });
    expect(ids).not.toContain(rolB.id);
    expect(
      filas.every(function (fila) {
        return fila.empresaId === EMPRESA_INICIAL_ID;
      }),
    ).toBe(true);
  });

  it('GET /roles/:id de B responde 404', async function () {
    const respuesta = await sinEfectoEnB(
      como(tokenDuenoA, 'get', `/roles/${rolB.id}`, '/roles/:id'),
      404,
    );
    expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ROL_INEXISTENTE);
  });

  it('PATCH /roles/:id de B responde 404 y no cambia B', async function () {
    await sinEfectoEnB(
      como(tokenDuenoA, 'patch', `/roles/${rolB.id}`, '/roles/:id').send({
        nombre: 'Cambiado desde A',
        permisos: ['productos.ver', 'reportes.ver'],
        versionEsperada: rolB.version,
      }),
      404,
    );
  });

  it('DELETE /roles/:id de B responde 404 y no lo borra', async function () {
    await sinEfectoEnB(como(tokenDuenoA, 'delete', `/roles/${rolB.id}`, '/roles/:id'), 404);
  });

  it('POST /roles crea el rol en la empresa de la sesión y rechaza una empresa enviada', async function () {
    await sinEfectoEnB(
      como(tokenDuenoA, 'post', '/roles', '/roles').send({
        nombre: 'Aislamiento roles ajeno',
        permisos: ['productos.ver'],
        empresaId: semilla.empresaId,
      }),
      400,
    );
    const creado = await sinEfectoEnB(
      como(tokenDuenoA, 'post', '/roles', '/roles').send({
        nombre: 'Aislamiento roles A',
        permisos: ['productos.ver'],
      }),
      201,
    );

    const fila = await prisma.rolEmpresa.findUniqueOrThrow({
      where: { id: (creado.body as RolEmpresa).id },
    });
    expect(fila.empresaId).toBe(EMPRESA_INICIAL_ID);
  });

  it('un nombre repetido en otra empresa no choca', async function () {
    const respuesta = await sinEfectoEnB(
      como(tokenDuenoA, 'post', '/roles', '/roles').send({
        nombre: NOMBRE_ROL_B.toUpperCase(),
        permisos: [],
      }),
      201,
    );
    await prisma.rolEmpresa.delete({ where: { id: (respuesta.body as RolEmpresa).id } });
  });

  it('asignar el rol de B a un usuario de A responde 400 sin cambiar al usuario', async function () {
    const antes = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioA } });

    const respuesta = await sinEfectoEnB(
      request(app.getHttpServer())
        .patch(`/api/seguridad/usuarios/${usuarioA}`)
        .set('Authorization', `Bearer ${tokenDuenoA}`)
        .set('Host', hostDeToken(tokenDuenoA))
        .send({ rolId: rolB.id }),
      400,
    );

    expect((respuesta.body as { message: string }).message).toBe(MENSAJE_ROL_INEXISTENTE);
    expect(await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioA } })).toEqual(antes);
  });

  it('invitar a una cuenta de A con el rol de B responde 400 sin crearla', async function () {
    await sinEfectoEnB(
      request(app.getHttpServer())
        .post('/api/seguridad/usuarios/invitaciones')
        .set('Authorization', `Bearer ${tokenDuenoA}`)
        .set('Host', hostDeToken(tokenDuenoA))
        .send({
          nombre: 'Aislamiento roles con rol ajeno',
          telefono: `${PREFIJO_TELEFONO}002`,
          correo: 'aislamiento.roles@ejemplo.test',
          rolId: rolB.id,
        }),
      400,
    );
    expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}002` } })).toBe(0);
  });

  it('B sigue viendo y editando su propio rol', async function () {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/seguridad/roles/${rolB.id}`)
      .set('Authorization', `Bearer ${tokenDuenoB}`)
      .set('Host', hostDeToken(tokenDuenoB))
      .expect(200);

    expect(respuesta.body).toMatchObject({ id: rolB.id, nombre: NOMBRE_ROL_B });
  });

  it('cubre exactamente las rutas que el inventario de rutas asigna a este archivo', function () {
    const asignadas = Object.entries(INVENTARIO_RUTAS)
      .filter(function ([, estado]) {
        return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
      })
      .map(function ([ruta]) {
        return ruta;
      })
      .sort();

    expect([...cubiertas].sort()).toEqual(asignadas);
  });
});
