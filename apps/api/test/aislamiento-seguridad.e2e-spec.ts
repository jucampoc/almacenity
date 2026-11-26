import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient, Rol } from './../src/generated/prisma/client';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { clientePropietario } from './propietario';

const ARCHIVO_CASOS = 'aislamiento-seguridad.e2e-spec.ts';
const PREFIJO_TELEFONO = '3990051';
const CONTRASENA_PRUEBA = 'clave-seguridad-e2e';
const TABLAS = ['usuarios', 'usuario_permisos', 'usuario_permisos_historial', 'clientes'];
const MARCAS_B = ['Usuario B', 'aislamiento-b.prueba', '3990098'];
const MENSAJE_INEXISTENTE = 'El usuario no existe';
const MENSAJE_TELEFONO_REPETIDO = 'El teléfono ya está registrado';
const MENSAJE_CORREO_REPETIDO = 'El correo ya está registrado';
const PERMISO_PRUEBA = 'reportes.ver';

type Metodo = 'get' | 'post' | 'patch' | 'put';

describe('Aislamiento de seguridad, usuarios y permisos entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenDueno: string;
  let tokenDesarrollador: string;
  let tokenEncargadaB: string;
  let idDesarrollador: number;
  let idPruebaA: number;
  let idEncargadaB: number;
  let idDuenoB: number;
  const cubiertas = new Set<string>();

  function como(token: string, metodo: Metodo, ruta: string, plantilla: string) {
    cubiertas.add(`${metodo.toUpperCase()} /api/seguridad${plantilla}`);
    return request(app.getHttpServer())
      [metodo](`/api/seguridad${ruta}`)
      .set('Authorization', `Bearer ${token}`);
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

  function sinDatosDeB(texto: string): void {
    for (const marca of MARCAS_B) {
      expect(texto).not.toContain(marca);
    }
  }

  async function noEncontrado(peticion: request.Test): Promise<void> {
    const antes = await huellaB();
    const respuesta = await peticion;
    expect(respuesta.status).toBe(404);
    expect((respuesta.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
    sinDatosDeB(respuesta.text);
    expect(await huellaB()).toEqual(antes);
  }

  async function entrar(telefono: string, contrasena: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function crearUsuarioA(sufijo: string, rol: Rol): Promise<number> {
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Seguridad e2e ${sufijo}`,
        telefono: `${PREFIJO_TELEFONO}${sufijo}`,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return usuario.id;
  }

  async function limpiarUsuariosA(): Promise<void> {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.usuarioPermisoHistorial.deleteMany({
      where: { OR: [{ usuario }, { realizadoPor: usuario }] },
    });
    await prisma.usuarioPermiso.deleteMany({
      where: { OR: [{ usuario }, { asignadoPor: usuario }] },
    });
    await prisma.cliente.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarUsuariosA();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    idEncargadaB = semilla.usuarios.encargada.id;
    idDuenoB = semilla.usuarios.dueno.id;
    await prisma.usuarioPermiso.create({
      data: {
        empresaId: semilla.empresaId,
        usuarioId: idEncargadaB,
        permiso: PERMISO_PRUEBA,
        tipo: 'concedido',
        asignadoPorId: idDuenoB,
      },
    });
    await prisma.usuarioPermisoHistorial.create({
      data: {
        empresaId: semilla.empresaId,
        usuarioId: idEncargadaB,
        permiso: PERMISO_PRUEBA,
        accion: 'conceder',
        realizadoPorId: idDuenoB,
      },
    });
    idDesarrollador = await crearUsuarioA('001', 'desarrollador');
    idPruebaA = await crearUsuarioA('002', 'empacador');
    tokenDueno = await entrar(
      process.env.SEMILLA_DUENO_TELEFONO as string,
      process.env.SEMILLA_DUENO_CONTRASENA as string,
    );
    tokenDesarrollador = await entrar(`${PREFIJO_TELEFONO}001`, CONTRASENA_PRUEBA);
    tokenEncargadaB = await entrar(semilla.usuarios.encargada.telefono, CONTRASENA_EMPRESA_B);
  });

  afterAll(async function () {
    await limpiarUsuariosA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('usuarios', function () {
    it('el listado de A no incluye usuarios de B, ni buscando su nombre o teléfono', async function () {
      for (const consulta of [
        '',
        '?busqueda=Usuario%20B',
        '?busqueda=3990098',
        '?rol=dueno',
        `?busqueda=${semilla.usuarios.encargada.telefono}`,
      ]) {
        const respuesta = await como(tokenDueno, 'get', `/usuarios${consulta}`, '/usuarios').expect(
          200,
        );
        const ids = (respuesta.body as UsuarioResumen[]).map(function (usuario) {
          return usuario.id;
        });
        expect(ids).not.toContain(idEncargadaB);
        expect(ids).not.toContain(idDuenoB);
        sinDatosDeB(respuesta.text);
      }
    });

    it('el listado de B solo incluye usuarios de B', async function () {
      const permisos = await prisma.usuarioPermiso.create({
        data: {
          empresaId: semilla.empresaId,
          usuarioId: idEncargadaB,
          permiso: 'usuarios.gestionar',
          tipo: 'concedido',
          asignadoPorId: idDuenoB,
        },
      });
      try {
        const respuesta = await como(tokenEncargadaB, 'get', '/usuarios', '/usuarios').expect(200);
        const filas = await prisma.usuario.findMany({
          where: {
            id: {
              in: (respuesta.body as UsuarioResumen[]).map(function (usuario) {
                return usuario.id;
              }),
            },
          },
          select: { empresaId: true },
        });
        expect(filas.length).toBeGreaterThan(0);
        expect(
          filas.every(function (fila) {
            return fila.empresaId === semilla.empresaId;
          }),
        ).toBe(true);
      } finally {
        await prisma.usuarioPermiso.delete({ where: { id: permisos.id } });
      }
    });

    it('GET /usuarios/:id de B responde 404', async function () {
      await noEncontrado(como(tokenDueno, 'get', `/usuarios/${idEncargadaB}`, '/usuarios/:id'));
    });

    it('PATCH /usuarios/:id de B responde 404 y no cambia B, tampoco al desactivar a su dueño', async function () {
      await noEncontrado(
        como(tokenDueno, 'patch', `/usuarios/${idEncargadaB}`, '/usuarios/:id').send({
          nombre: 'Cambiado desde A',
        }),
      );
      await noEncontrado(
        como(tokenDueno, 'patch', `/usuarios/${idDuenoB}`, '/usuarios/:id').send({ activo: false }),
      );
      await noEncontrado(
        como(tokenDueno, 'patch', `/usuarios/${idEncargadaB}`, '/usuarios/:id').send({
          rol: 'empacador',
        }),
      );
    });

    it('PUT /usuarios/:id/contrasena de B responde 404 y no cambia la contraseña', async function () {
      await noEncontrado(
        como(
          tokenDueno,
          'put',
          `/usuarios/${idEncargadaB}/contrasena`,
          '/usuarios/:id/contrasena',
        ).send({ contrasena: 'nueva-clave-desde-a' }),
      );
      await entrar(semilla.usuarios.encargada.telefono, CONTRASENA_EMPRESA_B);
    });

    it('POST /usuarios crea el usuario en la empresa de la sesión', async function () {
      const respuesta = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e nuevo',
          telefono: `${PREFIJO_TELEFONO}003`,
          contrasena: CONTRASENA_PRUEBA,
          rol: 'empacador',
        })
        .expect(201);

      const fila = await prisma.usuario.findUniqueOrThrow({
        where: { id: (respuesta.body as UsuarioResumen).id },
      });
      expect(fila.empresaId).toBe(EMPRESA_INICIAL_ID);
    });

    it('POST /usuarios rechaza con 400 una empresa enviada por el cliente', async function () {
      const antes = await huellaB();

      await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e ajeno',
          telefono: `${PREFIJO_TELEFONO}004`,
          contrasena: CONTRASENA_PRUEBA,
          rol: 'empacador',
          empresaId: semilla.empresaId,
        })
        .expect(400);

      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}004` } })).toBe(0);
      expect(await huellaB()).toEqual(antes);
    });

    it('POST /usuarios con el teléfono o el correo de B responde 409 sin datos de B', async function () {
      const antes = await huellaB();

      const telefono = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e repetido',
          telefono: semilla.usuarios.encargada.telefono,
          contrasena: CONTRASENA_PRUEBA,
          rol: 'empacador',
        })
        .expect(409);
      const correo = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e repetido',
          telefono: `${PREFIJO_TELEFONO}005`,
          correo: 'encargada@aislamiento-b.prueba',
          contrasena: CONTRASENA_PRUEBA,
          rol: 'empacador',
        })
        .expect(409);

      expect((telefono.body as { message: string }).message).toBe(MENSAJE_TELEFONO_REPETIDO);
      expect((correo.body as { message: string }).message).toBe(MENSAJE_CORREO_REPETIDO);
      expect(telefono.text).not.toContain('Usuario B');
      expect(correo.text).not.toContain('Usuario B');
      expect(await huellaB()).toEqual(antes);
    });

    it('PATCH /usuarios/:id de A con el correo de B responde 409 y no cambia B', async function () {
      const antes = await huellaB();

      const respuesta = await como(tokenDueno, 'patch', `/usuarios/${idPruebaA}`, '/usuarios/:id')
        .send({ correo: 'dueno@aislamiento-b.prueba' })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_CORREO_REPETIDO);
      expect(await huellaB()).toEqual(antes);
    });
  });

  describe('permisos', function () {
    it('GET /usuarios/:id/permisos de B responde 404', async function () {
      await noEncontrado(
        como(
          tokenDesarrollador,
          'get',
          `/usuarios/${idEncargadaB}/permisos`,
          '/usuarios/:id/permisos',
        ),
      );
    });

    it('GET /usuarios/:id/permisos/historial de B responde 404', async function () {
      await noEncontrado(
        como(
          tokenDesarrollador,
          'get',
          `/usuarios/${idEncargadaB}/permisos/historial`,
          '/usuarios/:id/permisos/historial',
        ),
      );
    });

    it('PUT /usuarios/:id/permisos/:codigo de B responde 404 sin crear ajustes ni historial', async function () {
      await noEncontrado(
        como(
          tokenDesarrollador,
          'put',
          `/usuarios/${idEncargadaB}/permisos/${PERMISO_PRUEBA}`,
          '/usuarios/:id/permisos/:codigo',
        ).send({ estado: 'quitado' }),
      );
    });

    it('POST /usuarios/:id/permisos/restablecer de B responde 404 sin borrar sus ajustes', async function () {
      await noEncontrado(
        como(
          tokenDesarrollador,
          'post',
          `/usuarios/${idEncargadaB}/permisos/restablecer`,
          '/usuarios/:id/permisos/restablecer',
        ),
      );
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEncargadaB } })).toBe(1);
    });

    it('los ajustes y el historial de A se guardan con la empresa del usuario', async function () {
      const antes = await huellaB();

      await como(
        tokenDesarrollador,
        'put',
        `/usuarios/${idPruebaA}/permisos/${PERMISO_PRUEBA}`,
        '/usuarios/:id/permisos/:codigo',
      )
        .send({ estado: 'concedido' })
        .expect(200);
      await como(
        tokenDesarrollador,
        'post',
        `/usuarios/${idPruebaA}/permisos/restablecer`,
        '/usuarios/:id/permisos/restablecer',
      ).expect(200);

      const historial = await prisma.usuarioPermisoHistorial.findMany({
        where: { usuarioId: idPruebaA },
        select: { empresaId: true, accion: true, realizadoPorId: true },
        orderBy: { id: 'asc' },
      });
      expect(historial.length).toBeGreaterThanOrEqual(2);
      for (const entrada of historial) {
        expect(entrada).toMatchObject({
          empresaId: EMPRESA_INICIAL_ID,
          realizadoPorId: idDesarrollador,
        });
      }
      expect(await huellaB()).toEqual(antes);

      const consulta = await como(
        tokenDesarrollador,
        'get',
        `/usuarios/${idPruebaA}/permisos/historial`,
        '/usuarios/:id/permisos/historial',
      ).expect(200);
      sinDatosDeB(consulta.text);
      const permisos = await como(
        tokenDesarrollador,
        'get',
        `/usuarios/${idPruebaA}/permisos`,
        '/usuarios/:id/permisos',
      ).expect(200);
      sinDatosDeB(permisos.text);
    });

    it('cambiar el rol de un usuario de A limpia solo sus ajustes', async function () {
      await prisma.usuarioPermiso.create({
        data: {
          usuarioId: idPruebaA,
          permiso: 'productos.gestionar',
          tipo: 'concedido',
          asignadoPorId: idDesarrollador,
        },
      });
      const antes = await huellaB();

      await como(tokenDueno, 'patch', `/usuarios/${idPruebaA}`, '/usuarios/:id')
        .send({ rol: 'encargada' })
        .expect(200);

      const ultima = await prisma.usuarioPermisoHistorial.findFirstOrThrow({
        where: { usuarioId: idPruebaA },
        orderBy: { id: 'desc' },
      });
      expect(ultima.empresaId).toBe(EMPRESA_INICIAL_ID);
      expect(await huellaB()).toEqual(antes);
    });
  });

  describe('perfil propio', function () {
    it('GET /perfil devuelve los datos del usuario de la sesión en cada empresa', async function () {
      const deB = await como(tokenEncargadaB, 'get', '/perfil', '/perfil').expect(200);
      const deA = await como(tokenDesarrollador, 'get', '/perfil', '/perfil').expect(200);

      expect(deB.body).toMatchObject({
        id: idEncargadaB,
        telefono: semilla.usuarios.encargada.telefono,
      });
      expect(deA.body).toMatchObject({ id: idDesarrollador });
      sinDatosDeB(deA.text);
    });

    it('PATCH /perfil con el teléfono o el correo de B responde 409 sin cambiar B', async function () {
      const antes = await huellaB();

      const telefono = await como(tokenDesarrollador, 'patch', '/perfil', '/perfil')
        .send({ telefono: semilla.usuarios.dueno.telefono })
        .expect(409);
      const correo = await como(tokenDesarrollador, 'patch', '/perfil', '/perfil')
        .send({ correo: 'dueno@aislamiento-b.prueba' })
        .expect(409);

      expect((telefono.body as { message: string }).message).toBe(MENSAJE_TELEFONO_REPETIDO);
      expect((correo.body as { message: string }).message).toBe(MENSAJE_CORREO_REPETIDO);
      expect(await huellaB()).toEqual(antes);
    });

    it('PUT /perfil/contrasena cambia solo la contraseña del usuario de la sesión', async function () {
      const antes = await huellaB();

      await como(tokenEncargadaB, 'put', '/perfil/contrasena', '/perfil/contrasena')
        .send({ contrasenaActual: CONTRASENA_EMPRESA_B, contrasenaNueva: 'clave-b-renovada' })
        .expect(204);

      const despues = await huellaB();
      expect(despues.usuarios).not.toBe(antes.usuarios);
      await entrar(semilla.usuarios.encargada.telefono, 'clave-b-renovada');
      await entrar(`${PREFIJO_TELEFONO}001`, CONTRASENA_PRUEBA);
    });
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
