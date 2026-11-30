import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  CuartoConCajas,
  Permiso,
  RespuestaInicioSesion,
  UbicacionConConteo,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-ubicaciones-1';
const PREFIJO_TELEFONO = '3990032';
const PREFIJO = 'E2E Adm';
const RUTA = '/api/inventario';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

describe('Administración de ubicaciones y cuartos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let productoId: number;
  let ubicacionOriginal: number | null;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function enviar(metodo: 'get' | 'post' | 'patch' | 'put', ruta: string, token: string) {
    return request(app.getHttpServer())
      [metodo](`${RUTA}${ruta}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function crearCuarto(nombre: string, token = tokenEncargada) {
    return (await enviar('post', '/cuartos', token).send({ nombre }).expect(201))
      .body as CuartoConCajas;
  }

  async function crearCaja(cuartoId: number, caja: string, token = tokenEncargada) {
    return (await enviar('post', '/ubicaciones', token).send({ cuartoId, caja }).expect(201))
      .body as UbicacionConConteo;
  }

  async function cuartos() {
    return (await enviar('get', '/cuartos', tokenDueno).expect(200)).body as CuartoConCajas[];
  }

  async function ubicaciones() {
    return (await enviar('get', '/ubicaciones', tokenDueno).expect(200))
      .body as UbicacionConConteo[];
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Ubicaciones e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiar() {
    if (productoId !== undefined) {
      await prisma.producto.update({
        where: { id: productoId },
        data: { ubicacionId: ubicacionOriginal },
      });
    }
    const delPrefijo = { startsWith: PREFIJO, mode: 'insensitive' as const };
    await prisma.ubicacion.deleteMany({ where: { cuarto: delPrefijo } });
    await prisma.cuarto.deleteMany({ where: { nombre: delPrefijo } });
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    const producto = await prisma.producto.findFirstOrThrow({ orderBy: { id: 'asc' } });
    productoId = producto.id;
    ubicacionOriginal = producto.ubicacionId;
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('permisos', function () {
    it('dueño, encargada y desarrollador crean y editan cuartos y cajas', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');
      const tokens = [tokenDueno, tokenEncargada, desarrollador.token];

      for (const [indice, token] of tokens.entries()) {
        const cuarto = await crearCuarto(`${PREFIJO} ${indice}`, token);
        await enviar('patch', `/cuartos/${cuarto.id}`, token)
          .send({ nombre: `${PREFIJO} ${indice} b` })
          .expect(200);
        const caja = await crearCaja(cuarto.id, 'Caja 1', token);
        await enviar('patch', `/ubicaciones/${caja.id}`, token)
          .send({ cuartoId: cuarto.id, caja: 'Caja 1 b' })
          .expect(200);
      }
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s no puede crear ni editar cuartos ni cajas', async function (_rol, token) {
      const cuarto = await crearCuarto(`${PREFIJO} Permisos`);
      const caja = await crearCaja(cuarto.id, 'Caja 1');

      const solicitudes = [
        function () {
          return enviar('post', '/cuartos', token()).send({ nombre: `${PREFIJO} Intruso` });
        },
        function () {
          return enviar('patch', `/cuartos/${cuarto.id}`, token()).send({
            nombre: `${PREFIJO} Intruso`,
          });
        },
        function () {
          return enviar('post', '/ubicaciones', token()).send({
            cuartoId: cuarto.id,
            caja: 'Caja 2',
          });
        },
        function () {
          return enviar('patch', `/ubicaciones/${caja.id}`, token()).send({
            cuartoId: cuarto.id,
            caja: 'Caja 9',
          });
        },
      ];
      for (const solicitud of solicitudes) {
        const respuesta = await solicitud().expect(403);
        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      }
      expect(
        (await cuartos()).some(function (registro) {
          return registro.nombre === `${PREFIJO} Intruso`;
        }),
      ).toBe(false);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer())
        .post(`${RUTA}/cuartos`)
        .send({ nombre: `${PREFIJO} X` })
        .expect(401);
    });

    it('el dueño y el empacador pueden consultar cuartos y ubicaciones; el distribuidor no', async function () {
      await enviar('get', '/cuartos', tokenDueno).expect(200);
      await enviar('get', '/ubicaciones', tokenDueno).expect(200);
      await enviar('get', '/cuartos', tokenEmpacador).expect(200);
      await enviar('get', '/ubicaciones', tokenEmpacador).expect(200);
      await enviar('get', '/cuartos', tokenDistribuidor).expect(403);
    });

    it('quitar ubicaciones.administrar retira el acceso y concederlo lo da', async function () {
      const encargada = await crearUsuarioPrueba('002', 'encargada');
      const empacador = await crearUsuarioPrueba('003', 'empacador');

      await ajustarPermiso(encargada.id, 'ubicaciones.administrar', 'quitado');
      await ajustarPermiso(empacador.id, 'ubicaciones.administrar', 'concedido');

      await enviar('post', '/cuartos', encargada.token)
        .send({ nombre: `${PREFIJO} Quitado` })
        .expect(403);
      await crearCuarto(`${PREFIJO} Concedido`, empacador.token);
    });

    it('el dueño no puede asignar ubicaciones a productos (no tiene ubicaciones.gestionar)', async function () {
      await enviar('put', `/productos/${productoId}/ubicacion`, tokenDueno)
        .send({ cuarto: `${PREFIJO} A`, caja: 'Caja 1' })
        .expect(403);
    });
  });

  describe('cuartos', function () {
    it('un cuarto nuevo aparece vacío en el listado y normaliza el nombre', async function () {
      const cuarto = await crearCuarto(`  ${PREFIJO}   Vacío  `);

      expect(cuarto).toMatchObject({ nombre: `${PREFIJO} Vacío`, cajas: 0 });
      expect(await cuartos()).toContainEqual({
        id: cuarto.id,
        nombre: `${PREFIJO} Vacío`,
        cajas: 0,
      });
    });

    it('no repite un cuarto sin distinguir mayúsculas', async function () {
      await crearCuarto(`${PREFIJO} Uno`);

      const respuesta = await enviar('post', '/cuartos', tokenEncargada)
        .send({ nombre: `${PREFIJO} UNO`.toLowerCase() })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        `Ya existe el cuarto "${PREFIJO} Uno"`,
      );
    });

    it('renombrar un cuarto renombra sus cajas y la ubicación de sus productos', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Viejo`);
      const caja = await crearCaja(cuarto.id, 'Caja 1');
      await prisma.producto.update({ where: { id: productoId }, data: { ubicacionId: caja.id } });

      const renombrado = (
        await enviar('patch', `/cuartos/${cuarto.id}`, tokenEncargada)
          .send({ nombre: `${PREFIJO} Nuevo` })
          .expect(200)
      ).body as CuartoConCajas;

      expect(renombrado).toEqual({ id: cuarto.id, nombre: `${PREFIJO} Nuevo`, cajas: 1 });
      expect(await ubicaciones()).toContainEqual({
        id: caja.id,
        cuarto: `${PREFIJO} Nuevo`,
        caja: 'Caja 1',
        productos: expect.any(Number) as number,
      });
      const producto = await prisma.producto.findUniqueOrThrow({
        where: { id: productoId },
        include: { ubicacion: true },
      });
      expect(producto.ubicacion?.cuarto).toBe(`${PREFIJO} Nuevo`);
    });

    it('renombrar a un cuarto existente responde 409; cambiar solo mayúsculas se permite', async function () {
      const uno = await crearCuarto(`${PREFIJO} Uno`);
      await crearCuarto(`${PREFIJO} Dos`);

      await enviar('patch', `/cuartos/${uno.id}`, tokenEncargada)
        .send({ nombre: `${PREFIJO} dos` })
        .expect(409);
      const respuesta = await enviar('patch', `/cuartos/${uno.id}`, tokenEncargada)
        .send({ nombre: `${PREFIJO} UNO` })
        .expect(200);

      expect((respuesta.body as CuartoConCajas).nombre).toBe(`${PREFIJO} UNO`);
    });

    it('un cuarto inexistente responde 404', async function () {
      await enviar('patch', '/cuartos/999999', tokenEncargada)
        .send({ nombre: `${PREFIJO} X` })
        .expect(404);
    });

    it.each([
      [{ nombre: '' }, 'El nombre del cuarto es obligatorio'],
      [{ nombre: '   ' }, 'El nombre del cuarto es obligatorio'],
      [{ nombre: 'x'.repeat(41) }, 'El nombre del cuarto debe tener entre 1 y 40 caracteres'],
      [{ nombre: 5 }, 'El nombre del cuarto debe ser un texto'],
      [{}, 'El nombre del cuarto es obligatorio'],
    ])('rechaza %j con 400', async function (cuerpo, mensaje) {
      const respuesta = await enviar('post', '/cuartos', tokenEncargada).send(cuerpo).expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });
  });

  describe('cajas', function () {
    it('crea una caja en un cuarto y la lista se actualiza', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Cajas`);

      const caja = await crearCaja(cuarto.id, '  Caja   7 ');

      expect(caja).toMatchObject({ cuarto: `${PREFIJO} Cajas`, caja: 'Caja 7', productos: 0 });
      expect(await ubicaciones()).toContainEqual(caja);
      expect(await cuartos()).toContainEqual({
        id: cuarto.id,
        nombre: `${PREFIJO} Cajas`,
        cajas: 1,
      });
    });

    it('no repite una caja en el mismo cuarto sin distinguir mayúsculas', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Cajas`);
      await crearCaja(cuarto.id, 'Caja 1');

      const respuesta = await enviar('post', '/ubicaciones', tokenEncargada)
        .send({ cuartoId: cuarto.id, caja: 'CAJA 1' })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        `Ya existe la caja "Caja 1" en el cuarto "${PREFIJO} Cajas"`,
      );
    });

    it('edita el nombre de una caja y la mueve a otro cuarto', async function () {
      const origen = await crearCuarto(`${PREFIJO} Origen`);
      const destino = await crearCuarto(`${PREFIJO} Destino`);
      const caja = await crearCaja(origen.id, 'Caja 1');

      const editada = (
        await enviar('patch', `/ubicaciones/${caja.id}`, tokenEncargada)
          .send({ cuartoId: destino.id, caja: 'Caja 5' })
          .expect(200)
      ).body as UbicacionConConteo;

      expect(editada).toEqual({
        id: caja.id,
        cuarto: `${PREFIJO} Destino`,
        caja: 'Caja 5',
        productos: 0,
      });
      expect(await cuartos()).toEqual(
        expect.arrayContaining([
          { id: origen.id, nombre: `${PREFIJO} Origen`, cajas: 0 },
          { id: destino.id, nombre: `${PREFIJO} Destino`, cajas: 1 },
        ]),
      );
    });

    it('editar hacia una caja existente responde 409 y sin cambios responde 200', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Cajas`);
      await crearCaja(cuarto.id, 'Caja 1');
      const segunda = await crearCaja(cuarto.id, 'Caja 2');

      await enviar('patch', `/ubicaciones/${segunda.id}`, tokenEncargada)
        .send({ cuartoId: cuarto.id, caja: 'caja 1' })
        .expect(409);
      await enviar('patch', `/ubicaciones/${segunda.id}`, tokenEncargada)
        .send({ cuartoId: cuarto.id, caja: 'Caja 2' })
        .expect(200);
    });

    it('un cuarto o una ubicación inexistentes responden 404', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Cajas`);

      await enviar('post', '/ubicaciones', tokenEncargada)
        .send({ cuartoId: 999999, caja: 'Caja 1' })
        .expect(404);
      await enviar('patch', '/ubicaciones/999999', tokenEncargada)
        .send({ cuartoId: cuarto.id, caja: 'Caja 1' })
        .expect(404);
    });

    it.each([
      [{ caja: 'Caja 1' }, 'El cuarto es obligatorio'],
      [{ cuartoId: 0, caja: 'Caja 1' }, 'El cuarto debe ser un número entero positivo'],
      [{ cuartoId: 'a', caja: 'Caja 1' }, 'El cuarto debe ser un número entero positivo'],
      [{ cuartoId: 1 }, 'La caja es obligatoria'],
      [{ cuartoId: 1, caja: 'x'.repeat(41) }, 'La caja debe tener entre 1 y 40 caracteres'],
    ])('rechaza %j con 400', async function (cuerpo, mensaje) {
      const respuesta = await enviar('post', '/ubicaciones', tokenEncargada)
        .send(cuerpo)
        .expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
    });

    it('rechaza campos no permitidos', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Cajas`);

      await enviar('post', '/ubicaciones', tokenEncargada)
        .send({ cuartoId: cuarto.id, caja: 'Caja 1', productos: 3 })
        .expect(400);
    });
  });

  describe('asignación de ubicaciones', function () {
    it('el empacador sigue creando la ubicación y su cuarto al asignar uno nuevo', async function () {
      await enviar('put', `/productos/${productoId}/ubicacion`, tokenEmpacador)
        .send({ cuarto: `${PREFIJO} Implícito`, caja: 'Caja 3' })
        .expect(200);

      expect(
        (await cuartos()).find(function (cuarto) {
          return cuarto.nombre === `${PREFIJO} Implícito`;
        }),
      ).toMatchObject({ cajas: 1 });
    });

    it('asignar con otras mayúsculas reutiliza el cuarto registrado sin duplicarlo', async function () {
      const cuarto = await crearCuarto(`${PREFIJO} Registrado`);

      const respuesta = await enviar('put', `/productos/${productoId}/ubicacion`, tokenEmpacador)
        .send({ cuarto: `${PREFIJO} REGISTRADO`, caja: 'Caja 1' })
        .expect(200);

      expect((respuesta.body as { ubicacion: { cuarto: string } }).ubicacion.cuarto).toBe(
        `${PREFIJO} Registrado`,
      );
      expect(
        (await cuartos()).filter(function (registro) {
          return registro.nombre.toLowerCase() === `${PREFIJO} registrado`.toLowerCase();
        }),
      ).toEqual([{ id: cuarto.id, nombre: `${PREFIJO} Registrado`, cajas: 1 }]);
    });

    it('crear el mismo cuarto en paralelo deja uno solo', async function () {
      const respuestas = await Promise.all([
        enviar('post', '/cuartos', tokenEncargada).send({ nombre: `${PREFIJO} Paralelo` }),
        enviar('post', '/cuartos', tokenDueno).send({ nombre: `${PREFIJO} PARALELO` }),
      ]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([201, 409]);
      expect(
        (await cuartos()).filter(function (cuarto) {
          return cuarto.nombre.toLowerCase() === `${PREFIJO} paralelo`.toLowerCase();
        }),
      ).toHaveLength(1);
    });
  });
});
