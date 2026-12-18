import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion, RolEmpresa, UsuarioResumen } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';
import {
  borrarSolicitudesInvitacionE2e,
  datosActivacion,
  enlaceRecibido,
  peticionCentral,
} from './cuentas-e2e';
import { hostDeToken } from './dominio-e2e';

const PREFIJO_TELEFONO = '3990056';
const PREFIJO_ROL = 'Admin roles e2e';
const CONTRASENA_PRUEBA = 'clave-roles-e2e';
const MENSAJE_ROL_DE_DESARROLLADOR =
  'El rol de un desarrollador no se asigna ni se cambia desde una empresa';
const MENSAJE_SOLO_ADMINISTRACION =
  'Solo el Administrador de la empresa puede administrar roles y usuarios';

type Metodo = 'get' | 'post' | 'patch' | 'delete';

describe('Administración de roles por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenDesarrollador: string;
  let idDesarrollador: number;
  let roles: RolEmpresa[];
  let secuencia = 0;
  let buzon: BuzonLocalCorreo;

  function como(token: string, metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())
      [metodo](`/api${ruta}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  function mensaje(respuesta: request.Response): unknown {
    return (respuesta.body as { message: unknown }).message;
  }

  async function entrar(telefono: string, contrasena: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function rolPorNombre(nombre: string): RolEmpresa {
    return roles.find(function (rol) {
      return rol.nombre === nombre;
    }) as RolEmpresa;
  }

  async function crearRol(nombre: string, permisos: string[]): Promise<RolEmpresa> {
    const respuesta = await como(tokenDueno, 'post', '/seguridad/roles')
      .send({ nombre: `${PREFIJO_ROL} ${nombre}`, permisos })
      .expect(201);
    return respuesta.body as RolEmpresa;
  }

  async function crearUsuarioConRol(rolId: number, activo = true) {
    secuencia++;
    const telefono = `${PREFIJO_TELEFONO}${String(secuencia).padStart(3, '0')}`;
    const correo = `usuario-${secuencia}@roles-e2e.prueba`;
    await como(tokenDueno, 'post', '/seguridad/usuarios/invitaciones')
      .send({
        nombre: `Usuario roles e2e ${secuencia}`,
        correo,
        telefono,
        rolId,
      })
      .expect(202);
    await app.get(TareasCuentasService).esperar();
    const { id } = await prisma.usuario.findFirstOrThrow({
      where: { empresaId: 1, correo },
      select: { id: true },
    });
    await peticionCentral(app, 'post', '/api/seguridad/activacion')
      .send(datosActivacion(enlaceRecibido(buzon, correo), CONTRASENA_PRUEBA))
      .expect(200);
    const usuario = (await como(tokenDueno, 'get', `/seguridad/usuarios/${id}`).expect(200))
      .body as UsuarioResumen;
    if (!activo) {
      await prisma.usuario.update({ where: { id: usuario.id }, data: { activo: false } });
    }
    return { ...usuario, telefono };
  }

  async function borrarDatosDeCuentas(): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await borrarSolicitudesInvitacionE2e(
        cliente,
        'SELECT id FROM usuarios WHERE telefono LIKE $1',
        [`${PREFIJO_TELEFONO}%`],
      );
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
    for (const tabla of ['enlaces_cuenta', 'aceptaciones_cuenta', 'sesiones_cuenta']) {
      await poolPropietario().query(
        `DELETE FROM ${tabla} WHERE usuario_id IN (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
        [`${PREFIJO_TELEFONO}%`],
      );
    }
  }

  async function refrescar(): Promise<void> {
    roles = (await como(tokenDueno, 'get', '/seguridad/roles').expect(200)).body as RolEmpresa[];
  }

  beforeAll(async function () {
    buzon = new BuzonLocalCorreo('test');
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await borrarDatosDeCuentas();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    const desarrollador = await prisma.usuario.create({
      data: {
        nombre: 'Desarrollador roles e2e',
        telefono: `${PREFIJO_TELEFONO}900`,
        ...(await asignacionDeRol('desarrollador')),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    tokenDueno = await entrar(
      process.env.SEMILLA_DUENO_TELEFONO as string,
      process.env.SEMILLA_DUENO_CONTRASENA as string,
    );
    tokenEncargada = await entrar('3000000001', process.env.SEMILLA_DUENO_CONTRASENA as string);
    tokenDesarrollador = await entrar(`${PREFIJO_TELEFONO}900`, CONTRASENA_PRUEBA);
    expect(desarrollador.rolId).toBeNull();
    idDesarrollador = desarrollador.id;
    await refrescar();
  });

  afterAll(async function () {
    const deLaPrueba = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await borrarDatosDeCuentas();
    await prisma.usuario.deleteMany({ where: { ...deLaPrueba, NOT: { id: idDesarrollador } } });
    await prisma.rolEmpresa.deleteMany({
      where: { empresaId: EMPRESA_INICIAL_ID, nombre: { startsWith: PREFIJO_ROL } },
    });
    await prisma.$transaction(async function (tx) {
      await tx.$executeRawUnsafe(
        'ALTER TABLE "roles_historial" DISABLE TRIGGER "roles_historial_inmutable"',
      );
      await tx.rolHistorial.deleteMany({ where: { realizadoPor: deLaPrueba } });
      await tx.$executeRawUnsafe(
        'ALTER TABLE "roles_historial" ENABLE TRIGGER "roles_historial_inmutable"',
      );
    });
    await prisma.rolPermiso.deleteMany({ where: { asignadoPor: deLaPrueba } });
    await prisma.usuario.deleteMany({ where: deLaPrueba });
    const dueno = roles.find(function (rol) {
      return rol.clase === 'dueno';
    }) as RolEmpresa;
    const cliente = roles.find(function (rol) {
      return rol.clase === 'cliente';
    }) as RolEmpresa;
    await prisma.rolEmpresa.update({ where: { id: dueno.id }, data: { nombre: 'Dueño' } });
    await prisma.rolEmpresa.update({ where: { id: cliente.id }, data: { nombre: 'Cliente' } });
    await app.close();
  });

  describe('listado', function () {
    it('el dueño ve los siete roles predeterminados con sus permisos y usuarios', function () {
      expect(
        roles
          .filter(function (rol) {
            return rol.predeterminado;
          })
          .map(function (rol) {
            return [rol.nombre, rol.clase, rol.protegido];
          }),
      ).toEqual([
        ['Dueño', 'dueno', true],
        ['Encargada', 'empleado', false],
        ['Empacador', 'empleado', false],
        ['Distribuidor', 'empleado', false],
        ['Cliente', 'cliente', true],
        ['Empleado', 'empleado', false],
        ['Administrador de tienda', 'empleado', false],
      ]);
      expect(rolPorNombre('Dueño').permisos).toEqual(
        expect.arrayContaining(['usuarios.gestionar', 'roles.administrar']),
      );
      expect(rolPorNombre('Dueño').usuariosActivos).toBeGreaterThanOrEqual(1);
    });

    it('solo quien tiene roles.administrar lista los roles', async function () {
      await como(tokenEncargada, 'get', '/seguridad/roles').expect(403);
      await como(tokenDesarrollador, 'get', '/seguridad/roles').expect(200);
    });
  });

  describe('crear y editar', function () {
    it('crea un rol de empleado con permisos de negocio, incluidos reportes, auditoría y costos (D15)', async function () {
      const rol = await crearRol('dirección', ['reportes.ver', 'auditoria.ver', 'costos.ver']);

      expect(rol).toMatchObject({
        clase: 'empleado',
        protegido: false,
        predeterminado: false,
        permisos: ['costos.ver', 'reportes.ver', 'auditoria.ver'],
        usuariosActivos: 0,
      });
      const historial = await prisma.rolHistorial.findMany({ where: { rolId: rol.id } });
      expect(
        historial
          .map(function (entrada) {
            return entrada.accion;
          })
          .sort(),
      ).toEqual(['creado', 'permiso_agregado', 'permiso_agregado', 'permiso_agregado']);
    });

    it.each([
      ['permisos.administrar'],
      ['usuarios.gestionar'],
      ['roles.administrar'],
      ['mis_pedidos.ver'],
      ['codigo.inexistente'],
      ['Reportes.ver'],
    ])('rechaza con 400 un rol de empleado con %s', async function (permiso) {
      const respuesta = await como(tokenDueno, 'post', '/seguridad/roles')
        .send({ nombre: `${PREFIJO_ROL} con ${permiso}`, permisos: [permiso] })
        .expect(400);

      expect(String(mensaje(respuesta))).toContain(permiso);
      expect(
        await prisma.rolEmpresa.count({ where: { nombre: `${PREFIJO_ROL} con ${permiso}` } }),
      ).toBe(0);
    });

    it('los nombres no se repiten sin distinguir mayúsculas y se normalizan los espacios', async function () {
      const rol = await crearRol('único', []);

      await como(tokenDueno, 'post', '/seguridad/roles')
        .send({ nombre: `  ${PREFIJO_ROL.toUpperCase()}   ÚNICO `, permisos: [] })
        .expect(409);
      expect(rol.nombre).toBe(`${PREFIJO_ROL} único`);
    });

    it('edita nombre y permisos con la versión esperada y rechaza una versión vieja', async function () {
      const rol = await crearRol('versión', ['productos.ver']);

      const editado = await como(tokenDueno, 'patch', `/seguridad/roles/${rol.id}`)
        .send({ permisos: ['productos.ver', 'alertas.ver'], versionEsperada: rol.version })
        .expect(200);
      const viejo = await como(tokenDueno, 'patch', `/seguridad/roles/${rol.id}`)
        .send({ nombre: `${PREFIJO_ROL} otra`, versionEsperada: rol.version })
        .expect(409);

      expect((editado.body as RolEmpresa).permisos).toEqual(['productos.ver', 'alertas.ver']);
      expect((viejo.body as { version: string }).version).toBe(
        (editado.body as RolEmpresa).version,
      );
    });

    it('el Dueño se renombra y cambia permisos de negocio, pero conserva los de administración (D12)', async function () {
      const dueno = rolPorNombre('Dueño');
      const sinObligatorios = dueno.permisos.filter(function (permiso) {
        return permiso !== 'roles.administrar';
      });

      await como(tokenDueno, 'patch', `/seguridad/roles/${dueno.id}`)
        .send({ permisos: sinObligatorios, versionEsperada: dueno.version })
        .expect(400);
      const renombrado = await como(tokenDueno, 'patch', `/seguridad/roles/${dueno.id}`)
        .send({ nombre: 'Propietario', versionEsperada: dueno.version })
        .expect(200);
      const sinReportes = (renombrado.body as RolEmpresa).permisos.filter(function (permiso) {
        return permiso !== 'reportes.ver';
      });
      const recortado = await como(tokenDueno, 'patch', `/seguridad/roles/${dueno.id}`)
        .send({ permisos: sinReportes, versionEsperada: (renombrado.body as RolEmpresa).version })
        .expect(200);
      const restaurado = await como(tokenDueno, 'patch', `/seguridad/roles/${dueno.id}`)
        .send({
          nombre: 'Dueño',
          permisos: dueno.permisos,
          versionEsperada: (recortado.body as RolEmpresa).version,
        })
        .expect(200);

      expect(renombrado.body).toMatchObject({ nombre: 'Propietario', clase: 'dueno' });
      expect((recortado.body as RolEmpresa).permisos).not.toContain('reportes.ver');
      expect((restaurado.body as RolEmpresa).permisos).toEqual(dueno.permisos);
      await refrescar();
    });

    it('el Cliente solo cambia de nombre (D13)', async function () {
      const cliente = rolPorNombre('Cliente');

      await como(tokenDueno, 'patch', `/seguridad/roles/${cliente.id}`)
        .send({ permisos: ['mis_pedidos.ver'], versionEsperada: cliente.version })
        .expect(400);
      await como(tokenDueno, 'patch', `/seguridad/roles/${cliente.id}`)
        .send({ clase: 'empleado', versionEsperada: cliente.version })
        .expect(400);
      const renombrado = await como(tokenDueno, 'patch', `/seguridad/roles/${cliente.id}`)
        .send({ nombre: 'Tienda', versionEsperada: cliente.version })
        .expect(200);
      await como(tokenDueno, 'patch', `/seguridad/roles/${cliente.id}`)
        .send({ nombre: 'Cliente', versionEsperada: (renombrado.body as RolEmpresa).version })
        .expect(200);

      expect((renombrado.body as RolEmpresa).permisos).toEqual([
        'mis_pedidos.crear',
        'mis_pedidos.ver',
        'mis_pedidos.gestionar',
      ]);
      await refrescar();
    });
  });

  describe('eliminar', function () {
    it('no elimina el Dueño ni el Cliente', async function () {
      for (const nombre of ['Dueño', 'Cliente']) {
        const respuesta = await como(
          tokenDueno,
          'delete',
          `/seguridad/roles/${rolPorNombre(nombre).id}`,
        ).expect(409);
        expect(mensaje(respuesta)).toBe(
          'El rol Administrador de la empresa y el rol Cliente no se pueden eliminar',
        );
      }
    });

    it('no elimina un rol con usuarios asignados, aunque estén inactivos', async function () {
      const conActivo = await crearRol('con activo', ['productos.ver']);
      const conInactivo = await crearRol('con inactivo', ['productos.ver']);
      await crearUsuarioConRol(conActivo.id);
      await crearUsuarioConRol(conInactivo.id, false);

      for (const rol of [conActivo, conInactivo]) {
        const respuesta = await como(tokenDueno, 'delete', `/seguridad/roles/${rol.id}`).expect(
          409,
        );
        expect(mensaje(respuesta)).toBe(
          'El rol tiene 1 usuario asignado. Asígnales otro rol antes de eliminarlo.',
        );
      }
      expect(
        await prisma.rolEmpresa.count({ where: { id: { in: [conActivo.id, conInactivo.id] } } }),
      ).toBe(2);
    });

    it('elimina un rol sin usuarios y deja constancia en el historial', async function () {
      const rol = await crearRol('libre', ['productos.ver']);

      await como(tokenDueno, 'delete', `/seguridad/roles/${rol.id}`).expect(204);

      expect(await prisma.rolEmpresa.count({ where: { id: rol.id } })).toBe(0);
      expect(
        await prisma.rolHistorial.count({ where: { rolId: rol.id, accion: 'eliminado' } }),
      ).toBe(1);
      await como(tokenDueno, 'get', `/seguridad/roles/${rol.id}`).expect(404);
    });
  });

  describe('solo el dueño administra roles y usuarios (D15)', function () {
    it('el desarrollador no crea, edita ni elimina roles, y no queda historial a su nombre', async function () {
      const rol = await crearRol('intocable por dev', ['productos.ver']);

      for (const peticion of [
        function () {
          return como(tokenDesarrollador, 'post', '/seguridad/roles').send({
            nombre: `${PREFIJO_ROL} del desarrollador`,
            permisos: ['productos.ver'],
          });
        },
        function () {
          return como(tokenDesarrollador, 'patch', `/seguridad/roles/${rol.id}`).send({
            nombre: `${PREFIJO_ROL} del dev editado`,
            permisos: ['alertas.ver'],
            versionEsperada: rol.version,
          });
        },
        function () {
          return como(tokenDesarrollador, 'delete', `/seguridad/roles/${rol.id}`);
        },
      ]) {
        const respuesta = await peticion().expect(403);
        expect(mensaje(respuesta)).toBe(MENSAJE_SOLO_ADMINISTRACION);
      }

      expect(
        await prisma.rolEmpresa.count({ where: { nombre: `${PREFIJO_ROL} del desarrollador` } }),
      ).toBe(0);
      expect(
        await prisma.rolEmpresa.findUniqueOrThrow({
          where: { id: rol.id },
          select: { nombre: true },
        }),
      ).toEqual({ nombre: rol.nombre });
      expect(
        await prisma.rolHistorial.count({
          where: { realizadoPorId: idDesarrollador, nombreRol: { startsWith: PREFIJO_ROL } },
        }),
      ).toBe(0);
    });

    it('el desarrollador no crea usuarios ni les asigna rol', async function () {
      const rol = await crearRol('solo del dueño', ['productos.ver']);
      const dueno = rolPorNombre('Dueño');
      const creado = await como(tokenDesarrollador, 'post', '/seguridad/usuarios/invitaciones')
        .send({
          nombre: 'Creado por desarrollador',
          correo: 'creado-800@roles-e2e.prueba',
          telefono: `${PREFIJO_TELEFONO}800`,
          rolId: rol.id,
        })
        .expect(403);
      expect(mensaje(creado)).toBe(MENSAJE_SOLO_ADMINISTRACION);
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}800` } })).toBe(0);

      const usuario = await crearUsuarioConRol(rol.id);
      const ascendido = await como(tokenDesarrollador, 'patch', `/seguridad/usuarios/${usuario.id}`)
        .send({ rolId: dueno.id })
        .expect(403);
      expect(mensaje(ascendido)).toBe(MENSAJE_SOLO_ADMINISTRACION);
      expect(
        await prisma.usuario.findUniqueOrThrow({
          where: { id: usuario.id },
          select: { clase: true, rolId: true },
        }),
      ).toEqual({ clase: 'empleado', rolId: rol.id });
    });

    it('el dueño crea un usuario y le asigna roles de dueño y de empleado', async function () {
      const rol = await crearRol('asignable por dueño', ['productos.ver']);
      const dueno = rolPorNombre('Dueño');
      const usuario = await crearUsuarioConRol(rol.id);
      expect(usuario).toMatchObject({ clase: 'empleado', rolAsignado: { id: rol.id } });

      const ascendido = await como(tokenDueno, 'patch', `/seguridad/usuarios/${usuario.id}`)
        .send({ rolId: dueno.id })
        .expect(200);
      expect(ascendido.body).toMatchObject({ clase: 'dueno', rolAsignado: { id: dueno.id } });
      await como(tokenDueno, 'patch', `/seguridad/usuarios/${usuario.id}`)
        .send({ rolId: rol.id })
        .expect(200);
    });

    it('la encargada no crea, edita ni elimina roles ni crea usuarios', async function () {
      const rol = await crearRol('para la encargada', []);

      for (const peticion of [
        function () {
          return como(tokenEncargada, 'post', '/seguridad/roles').send({
            nombre: `${PREFIJO_ROL} de la encargada`,
            permisos: [],
          });
        },
        function () {
          return como(tokenEncargada, 'patch', `/seguridad/roles/${rol.id}`).send({
            nombre: `${PREFIJO_ROL} cambiado`,
            versionEsperada: rol.version,
          });
        },
        function () {
          return como(tokenEncargada, 'delete', `/seguridad/roles/${rol.id}`);
        },
        function () {
          return como(tokenEncargada, 'post', '/seguridad/usuarios/invitaciones').send({
            nombre: 'Creado por encargada',
            correo: 'creado-802@roles-e2e.prueba',
            telefono: `${PREFIJO_TELEFONO}802`,
            rolId: rol.id,
          });
        },
      ]) {
        const respuesta = await peticion().expect(403);
        expect(mensaje(respuesta)).toBe('No tienes permiso para realizar esta acción');
      }
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}802` } })).toBe(0);
    });

    it('nadie cambia el rolId de un desarrollador: ni el dueño, ni otro desarrollador, ni él mismo', async function () {
      const otro = await prisma.usuario.create({
        data: {
          nombre: 'Otro desarrollador roles e2e',
          telefono: `${PREFIJO_TELEFONO}901`,
          ...(await asignacionDeRol('desarrollador')),
          contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
        },
      });
      const destinos = [rolPorNombre('Encargada').id, rolPorNombre('Dueño').id, 999999];

      for (const [token, id, esperado] of [
        [tokenDueno, otro.id, MENSAJE_ROL_DE_DESARROLLADOR],
        [tokenDesarrollador, otro.id, MENSAJE_SOLO_ADMINISTRACION],
        [tokenDesarrollador, idDesarrollador, MENSAJE_SOLO_ADMINISTRACION],
      ] as const) {
        for (const rolId of destinos) {
          const respuesta = await como(token, 'patch', `/seguridad/usuarios/${id}`)
            .send({ rolId })
            .expect(403);
          expect(mensaje(respuesta)).toBe(esperado);
        }
      }
      for (const id of [otro.id, idDesarrollador]) {
        expect(
          await prisma.usuario.findUniqueOrThrow({
            where: { id },
            select: { clase: true, rolId: true },
          }),
        ).toEqual({ clase: 'desarrollador', rolId: null });
      }
    });

    it('el dueño no administra roles ni usuarios de otra empresa', async function () {
      const ajena = await prisma.empresa.create({
        data: { nombre: 'Empresa roles e2e ajena', identificador: 'roles-e2e-ajena' },
      });
      try {
        const rolAjeno = await prisma.rolEmpresa.findFirstOrThrow({
          where: { empresaId: ajena.id, clase: 'empleado' },
        });
        await como(tokenDesarrollador, 'get', `/seguridad/roles/${rolAjeno.id}`).expect(404);
        await como(tokenDueno, 'get', `/seguridad/roles/${rolAjeno.id}`).expect(404);
        await como(tokenDueno, 'patch', `/seguridad/roles/${rolAjeno.id}`)
          .send({ nombre: 'Cambiado', versionEsperada: rolAjeno.actualizadoEn.toISOString() })
          .expect(404);
        await como(tokenDueno, 'delete', `/seguridad/roles/${rolAjeno.id}`).expect(404);
        const conRolAjeno = await como(tokenDueno, 'post', '/seguridad/usuarios/invitaciones')
          .send({
            nombre: 'Con rol ajeno',
            correo: 'creado-803@roles-e2e.prueba',
            telefono: `${PREFIJO_TELEFONO}803`,
            rolId: rolAjeno.id,
          })
          .expect(400);
        expect(mensaje(conRolAjeno)).toBe('El rol no existe');
        const rolPropio = await crearRol('para el ajeno', []);
        expect(rolPropio.id).not.toBe(rolAjeno.id);
        expect(
          await prisma.rolEmpresa.findUniqueOrThrow({
            where: { id: rolAjeno.id },
            select: { nombre: true },
          }),
        ).toEqual({ nombre: rolAjeno.nombre });
      } finally {
        await prisma.$transaction(async function (tx) {
          await tx.$executeRawUnsafe(
            'ALTER TABLE "roles_historial" DISABLE TRIGGER "roles_historial_inmutable"',
          );
          await tx.rolHistorial.deleteMany({ where: { empresaId: ajena.id } });
          await tx.$executeRawUnsafe(
            'ALTER TABLE "roles_historial" ENABLE TRIGGER "roles_historial_inmutable"',
          );
          await tx.rolPermiso.deleteMany({ where: { empresaId: ajena.id } });
          await tx.rolEmpresa.deleteMany({ where: { empresaId: ajena.id } });
          await tx.empresa.delete({ where: { id: ajena.id } });
        });
      }
    });

    it('nadie crea ni asigna el rol desarrollador desde la empresa', async function () {
      const creado = await como(tokenDueno, 'post', '/seguridad/usuarios/invitaciones')
        .send({
          nombre: 'Desarrollador desde la empresa',
          correo: 'creado-801@roles-e2e.prueba',
          telefono: `${PREFIJO_TELEFONO}801`,
          rol: 'desarrollador',
        })
        .expect(400);

      expect((creado.body as { message: string[] }).message).toContain(
        'La propiedad rol no está permitida',
      );
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}801` } })).toBe(0);
    });
  });

  describe('asignación y cambios inmediatos', function () {
    it('un usuario creado con rolId recibe ese rol y su clase', async function () {
      const rol = await crearRol('asignado', ['productos.ver']);

      const usuario = await crearUsuarioConRol(rol.id);

      expect(usuario).toMatchObject({
        clase: 'empleado',
        rolAsignado: { id: rol.id, nombre: rol.nombre, clase: 'empleado' },
      });
    });

    it('quitar o agregar un permiso al rol aplica en la siguiente petición con el mismo token', async function () {
      const rol = await crearRol('inmediato', ['productos.ver']);
      const usuario = await crearUsuarioConRol(rol.id);
      const token = await entrar(usuario.telefono, CONTRASENA_PRUEBA);
      await como(token, 'get', '/inventario/productos').expect(200);

      const sinProductos = await como(tokenDueno, 'patch', `/seguridad/roles/${rol.id}`)
        .send({ permisos: [], versionEsperada: rol.version })
        .expect(200);
      await como(token, 'get', '/inventario/productos').expect(403);

      await como(tokenDueno, 'patch', `/seguridad/roles/${rol.id}`)
        .send({
          permisos: ['productos.ver'],
          versionEsperada: (sinProductos.body as RolEmpresa).version,
        })
        .expect(200);
      await como(token, 'get', '/inventario/productos').expect(200);
    });

    it('cambiar el rol de un usuario aplica en la siguiente petición', async function () {
      const conProductos = await crearRol('con productos', ['productos.ver']);
      const sinProductos = await crearRol('sin productos', ['alertas.ver']);
      const usuario = await crearUsuarioConRol(conProductos.id);
      const token = await entrar(usuario.telefono, CONTRASENA_PRUEBA);
      await como(token, 'get', '/inventario/productos').expect(200);

      await como(tokenDueno, 'patch', `/seguridad/usuarios/${usuario.id}`)
        .send({ rolId: sinProductos.id })
        .expect(200);

      await como(token, 'get', '/inventario/productos').expect(403);
      await como(token, 'get', '/inventario/alertas-stock').expect(200);
      const perfil = await como(token, 'get', '/seguridad/perfil').expect(200);
      expect(perfil.body).toMatchObject({
        rolAsignado: { id: sinProductos.id },
        permisos: ['alertas.ver'],
      });
    });

    it('un permiso de plataforma escrito a mano en un rol no da acceso', async function () {
      const rol = await crearRol('manipulado', ['productos.ver']);
      const usuario = await crearUsuarioConRol(rol.id);
      const token = await entrar(usuario.telefono, CONTRASENA_PRUEBA);
      const asignado = await prisma.rolPermiso.create({
        data: { empresaId: EMPRESA_INICIAL_ID, rolId: rol.id, permiso: 'reportes.ver' },
      });

      const perfil = await como(token, 'get', '/seguridad/perfil').expect(200);

      expect((perfil.body as { permisos: string[] }).permisos).toContain('reportes.ver');
      await prisma.rolPermiso.delete({ where: { id: asignado.id } });
      await expect(
        prisma.rolPermiso.create({
          data: { empresaId: EMPRESA_INICIAL_ID, rolId: rol.id, permiso: 'permisos.administrar' },
        }),
      ).rejects.toThrow();
      await como(token, 'get', '/seguridad/permisos/catalogo').expect(403);
    });

    it('el dueño no se quita su propio rol de dueño', async function () {
      const perfil = await como(tokenDueno, 'get', '/seguridad/perfil').expect(200);

      await como(tokenDueno, 'patch', `/seguridad/usuarios/${(perfil.body as { id: number }).id}`)
        .send({ rolId: rolPorNombre('Encargada').id })
        .expect(400);
    });
  });
});
