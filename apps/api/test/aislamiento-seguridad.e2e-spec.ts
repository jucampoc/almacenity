import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  PREFIJO_TELEFONO_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  borrarHistorialPermisosDePrueba,
  clientePropietario,
  quitarAjustesDePrueba,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-seguridad.e2e-spec.ts';
const PREFIJO_TELEFONO = '3990051';
const CONTRASENA_PRUEBA = 'clave-seguridad-e2e';
const TABLAS = ['usuarios', 'usuario_permisos_historial', 'clientes', 'roles', 'rol_permisos'];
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

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function crearUsuarioA(sufijo: string, rol: RolDeSemilla): Promise<number> {
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Seguridad e2e ${sufijo}`,
        telefono: `${PREFIJO_TELEFONO}${sufijo}`,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return usuario.id;
  }

  async function limpiarUsuariosA(): Promise<void> {
    const usuario = {
      OR: [
        { telefono: { startsWith: PREFIJO_TELEFONO } },
        { empresaId: EMPRESA_INICIAL_ID, telefono: { startsWith: PREFIJO_TELEFONO_B } },
      ],
    };
    await borrarHistorialPermisosDePrueba({ OR: [{ usuario }, { realizadoPor: usuario }] });
    await quitarAjustesDePrueba({ where: { usuario } });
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
    await ajustarPermisosDePrueba({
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
    tokenEncargadaB = await entrar(
      semilla.usuarios.encargada.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
  });

  afterAll(async function () {
    await limpiarUsuariosA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('usuarios', function () {
    it('el listado de A no incluye usuarios de B, ni buscando su nombre o teléfono', async function () {
      const duenoA = (await asignacionDeRol('dueno')).rolId as number;
      const duenoB = (await asignacionDeRol('dueno', semilla.empresaId)).rolId as number;
      for (const consulta of [
        '',
        '?busqueda=Usuario%20B',
        '?busqueda=3990098',
        `?rolId=${duenoA}`,
        `?rolId=${duenoB}`,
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
      const tokenDuenoB = await entrar(
        semilla.usuarios.dueno.telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      );
      {
        const respuesta = await como(tokenDuenoB, 'get', '/usuarios', '/usuarios').expect(200);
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
          rolId: (await asignacionDeRol('empacador')).rolId,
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
      await entrar(semilla.usuarios.encargada.telefono, CONTRASENA_EMPRESA_B, HOST_EMPRESA_B);
    });

    it('POST /usuarios crea el usuario en la empresa de la sesión', async function () {
      const respuesta = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e nuevo',
          telefono: `${PREFIJO_TELEFONO}003`,
          contrasena: CONTRASENA_PRUEBA,
          rolId: (await asignacionDeRol('empacador')).rolId,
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
          rolId: (await asignacionDeRol('empacador')).rolId,
          empresaId: semilla.empresaId,
        })
        .expect(400);

      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}004` } })).toBe(0);
      expect(await huellaB()).toEqual(antes);
    });

    it('POST /usuarios con el teléfono y el correo de B crea el usuario en A sin cambiar B', async function () {
      const antes = await huellaB();
      const rolId = (await asignacionDeRol('empacador')).rolId;

      const creado = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e con credenciales de B',
          telefono: semilla.usuarios.encargada.telefono,
          correo: 'encargada@aislamiento-b.prueba',
          contrasena: CONTRASENA_PRUEBA,
          rolId,
        })
        .expect(201);
      const telefono = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e repetido',
          telefono: semilla.usuarios.encargada.telefono,
          contrasena: CONTRASENA_PRUEBA,
          rolId,
        })
        .expect(409);
      const correo = await como(tokenDueno, 'post', '/usuarios', '/usuarios')
        .send({
          nombre: 'Seguridad e2e repetido',
          telefono: `${PREFIJO_TELEFONO}005`,
          correo: 'encargada@aislamiento-b.prueba',
          contrasena: CONTRASENA_PRUEBA,
          rolId,
        })
        .expect(409);

      const fila = await prisma.usuario.findUniqueOrThrow({
        where: { id: (creado.body as UsuarioResumen).id },
      });
      expect(fila).toMatchObject({
        empresaId: EMPRESA_INICIAL_ID,
        telefono: semilla.usuarios.encargada.telefono,
        correo: 'encargada@aislamiento-b.prueba',
      });
      expect((telefono.body as { message: string }).message).toBe(MENSAJE_TELEFONO_REPETIDO);
      expect((correo.body as { message: string }).message).toBe(MENSAJE_CORREO_REPETIDO);
      expect(creado.text).not.toContain('Usuario B');
      expect(await huellaB()).toEqual(antes);
      await prisma.usuario.delete({ where: { id: fila.id } });
    });

    it('PATCH /usuarios/:id de A acepta el correo de B y no cambia B', async function () {
      const antes = await huellaB();

      try {
        await como(tokenDueno, 'patch', `/usuarios/${idPruebaA}`, '/usuarios/:id')
          .send({ correo: 'dueno@aislamiento-b.prueba' })
          .expect(200);

        const fila = await prisma.usuario.findUniqueOrThrow({ where: { id: idPruebaA } });
        expect(fila).toMatchObject({
          empresaId: EMPRESA_INICIAL_ID,
          correo: 'dueno@aislamiento-b.prueba',
        });
        expect(await huellaB()).toEqual(antes);
      } finally {
        await prisma.usuario.update({ where: { id: idPruebaA }, data: { correo: null } });
      }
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

    it('los permisos de un usuario de A salen de su rol, sin datos de B', async function () {
      const antes = await huellaB();

      const consulta = await como(
        tokenDesarrollador,
        'get',
        `/usuarios/${idPruebaA}/permisos/historial`,
        '/usuarios/:id/permisos/historial',
      ).expect(200);
      const permisos = await como(
        tokenDesarrollador,
        'get',
        `/usuarios/${idPruebaA}/permisos`,
        '/usuarios/:id/permisos',
      ).expect(200);

      sinDatosDeB(consulta.text);
      sinDatosDeB(permisos.text);
      expect(permisos.body).toMatchObject({
        usuarioId: idPruebaA,
        clase: 'empleado',
        rolAsignado: { nombre: 'Empacador', clase: 'empleado' },
      });
      expect(await huellaB()).toEqual(antes);
    });

    it('cambiar el rol de un usuario de A no toca B', async function () {
      const antes = await huellaB();

      await como(tokenDueno, 'patch', `/usuarios/${idPruebaA}`, '/usuarios/:id')
        .send({ rolId: (await asignacionDeRol('encargada')).rolId })
        .expect(200);

      const usuario = await prisma.usuario.findUniqueOrThrow({
        where: { id: idPruebaA },
        include: { rolAsignado: true },
      });
      expect(usuario.rolAsignado).toMatchObject({
        empresaId: EMPRESA_INICIAL_ID,
        nombre: 'Encargada',
      });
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

    it('PATCH /perfil acepta el teléfono y el correo de B sin cambiar B', async function () {
      const antes = await huellaB();
      const original = await prisma.usuario.findUniqueOrThrow({ where: { id: idDesarrollador } });

      try {
        await como(tokenDesarrollador, 'patch', '/perfil', '/perfil')
          .send({ telefono: semilla.usuarios.dueno.telefono, correo: 'dueno@aislamiento-b.prueba' })
          .expect(200);

        const fila = await prisma.usuario.findUniqueOrThrow({ where: { id: idDesarrollador } });
        expect(fila).toMatchObject({
          empresaId: EMPRESA_INICIAL_ID,
          telefono: semilla.usuarios.dueno.telefono,
          correo: 'dueno@aislamiento-b.prueba',
        });
        expect(await huellaB()).toEqual(antes);
      } finally {
        await prisma.usuario.update({
          where: { id: idDesarrollador },
          data: { telefono: original.telefono, correo: original.correo },
        });
      }
    });

    it('PUT /perfil/contrasena cambia solo la contraseña del usuario de la sesión', async function () {
      const antes = await huellaB();

      await como(tokenEncargadaB, 'put', '/perfil/contrasena', '/perfil/contrasena')
        .send({ contrasenaActual: CONTRASENA_EMPRESA_B, contrasenaNueva: 'clave-b-renovada' })
        .expect(204);

      const despues = await huellaB();
      expect(despues.usuarios).not.toBe(antes.usuarios);
      await entrar(semilla.usuarios.encargada.telefono, 'clave-b-renovada', HOST_EMPRESA_B);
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
