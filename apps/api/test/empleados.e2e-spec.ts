import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { asignacionDeRol, clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-empleados-e2e-1';
const PREFIJO = '3990133';
const RUTA = '/api/seguridad/empleados';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_INEXISTENTE = 'El empleado no existe';

describe('Cuentas de empleados comunes (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenAdminTienda: string;
  let tokenDesarrollador: string;
  let idOtroAdminTienda: number;
  let idDueno: number;
  let idCliente: number;
  let idEncargada: number;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'patch', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearUsuario(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Empleados e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, telefono };
  }

  async function idDe(telefono: string) {
    return (await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial(telefono) }))
      .id;
  }

  async function limpiar() {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO } } });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    const adminTienda = await crearUsuario('001', 'administrador_tienda');
    tokenAdminTienda = await entrar(adminTienda.telefono, CONTRASENA_PRUEBA);
    idOtroAdminTienda = (await crearUsuario('002', 'administrador_tienda')).id;
    const desarrollador = await crearUsuario('003', 'desarrollador');
    tokenDesarrollador = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);
    idDueno = await idDe(process.env.SEMILLA_DUENO_TELEFONO as string);
    idCliente = await idDe('3000000004');
    idEncargada = await idDe('3000000001');
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  it('el Administrador de tienda lista solo empleados comunes de su empresa', async function () {
    const respuesta = await como(tokenAdminTienda, 'get', `${RUTA}?busqueda=${PREFIJO}`).expect(
      200,
    );
    const ids = (respuesta.body as UsuarioResumen[]).map(function (usuario) {
      return usuario.id;
    });
    expect(ids).not.toContain(idOtroAdminTienda);

    const todos = (await como(tokenAdminTienda, 'get', RUTA).expect(200)).body as UsuarioResumen[];
    const idsTodos = todos.map(function (usuario) {
      return usuario.id;
    });
    expect(idsTodos).toContain(idEncargada);
    expect(idsTodos).not.toContain(idDueno);
    expect(idsTodos).not.toContain(idCliente);
    expect(
      todos.every(function (usuario) {
        return usuario.clase === 'empleado';
      }),
    ).toBe(true);
  });

  it('cambia el nombre y el estado de un empleado común; desactivado ya no inicia sesión', async function () {
    const comun = await crearUsuario('010', 'empleado');

    const respuesta = await como(tokenAdminTienda, 'patch', `${RUTA}/${comun.id}`)
      .send({ nombre: 'Empleado renombrado', activo: false })
      .expect(200);

    expect(respuesta.body as UsuarioResumen).toMatchObject({
      id: comun.id,
      nombre: 'Empleado renombrado',
      activo: false,
    });
    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono: comun.telefono, contrasena: CONTRASENA_PRUEBA })
      .expect(401);
  });

  it.each(['correo', 'telefono', 'rolId', 'contrasena'])(
    'rechaza con 400 el campo %s',
    async function (campo) {
      const comun = await crearUsuario('011', 'empleado');
      try {
        await como(tokenAdminTienda, 'patch', `${RUTA}/${comun.id}`)
          .send({ [campo]: campo === 'rolId' ? 1 : 'valor-nuevo@prueba.co' })
          .expect(400);
      } finally {
        await prisma.usuario.delete({ where: { id: comun.id } });
      }
    },
  );

  it('responde 404 para otro Administrador de tienda, el Administrador de la empresa y un cliente', async function () {
    for (const id of [idOtroAdminTienda, idDueno, idCliente]) {
      const lectura = await como(tokenAdminTienda, 'get', `${RUTA}/${id}`).expect(404);
      expect((lectura.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
      const edicion = await como(tokenAdminTienda, 'patch', `${RUTA}/${id}`)
        .send({ activo: false })
        .expect(404);
      expect((edicion.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
    }
    expect((await prisma.usuario.findUniqueOrThrow({ where: { id: idDueno } })).activo).toBe(true);
  });

  it('el Administrador de la empresa también gestiona empleados comunes (D12)', async function () {
    const comun = await crearUsuario('012', 'empleado');
    await como(tokenDueno, 'patch', `${RUTA}/${comun.id}`)
      .send({ nombre: 'Por el dueño' })
      .expect(200);
  });

  it('la encargada sin empleados.gestionar recibe 403 y el desarrollador también', async function () {
    const sinPermiso = await como(tokenEncargada, 'get', RUTA).expect(403);
    expect((sinPermiso.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    await como(tokenDesarrollador, 'get', RUTA).expect(403);
  });

  it('el Administrador de tienda no puede usar las rutas de usuarios ni de roles', async function () {
    await como(tokenAdminTienda, 'get', '/api/seguridad/usuarios').expect(403);
    await como(tokenAdminTienda, 'get', '/api/seguridad/roles').expect(403);
  });
});
