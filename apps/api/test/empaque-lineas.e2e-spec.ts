import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  DetallePedidoEmpleado,
  ErrorLineasSinEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoCliente,
  PedidoPorEmpacar,
  RespuestaInicioSesion,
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
const CONTRASENA_PRUEBA = 'clave-lineas-1';
const PREFIJO_TELEFONO = '3990041';
const RUTA = '/api/ventas/empaque/pedidos';

interface LineaPrueba {
  varianteId: number;
  cantidad: number;
  precioEsperado: number;
}

describe('Empaque por línea (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  const tokens: Record<string, string> = {};
  let idEmpacador: number;
  let escoba: LineaPrueba;
  let toalla: LineaPrueba;
  let respaldos: { id: number; stockActual: number; stockReservado: number }[];
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post' | 'put', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  function marcar(
    numero: number | string,
    varianteId: number | string,
    empacada: unknown,
    token = tokens.empacador,
  ) {
    return como(token, 'put', `${RUTA}/${numero}/lineas/${varianteId}`).send({ empacada });
  }

  function empacar(numero: number, token = tokens.empacador) {
    return como(token, 'post', `${RUTA}/${numero}/empacar`);
  }

  async function lineaDe(codigo: string, cantidad: number): Promise<LineaPrueba> {
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo }, activo: true },
      orderBy: { id: 'asc' },
    });
    const precio = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    return { varianteId: variante.id, cantidad, precioEsperado: Number(precio.precio) };
  }

  async function crearFacturado(lineas: LineaPrueba[] = [escoba, toalla]): Promise<PedidoCliente> {
    const respuesta = await como(tokens.cliente, 'post', '/api/ventas/pedidos')
      .send({ lineas, claveIdempotencia: randomUUID() })
      .expect(201);
    const pedido = respuesta.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    const detalle = await como(
      tokens.encargada,
      'get',
      `/api/ventas/pedidos/${pedido.numero}`,
    ).expect(200);
    await como(tokens.encargada, 'post', `/api/ventas/pedidos/${pedido.numero}/facturar`)
      .send({
        formaPago: 'contado',
        versionEsperada: (detalle.body as DetallePedidoEmpleado).version,
      })
      .expect(201);
    return pedido;
  }

  function lineasEnBase(pedidoId: number) {
    return prisma.pedidoDetalle.findMany({ where: { pedidoId }, orderBy: { id: 'asc' } });
  }

  async function enLista(numero: number, token = tokens.empacador): Promise<PedidoPorEmpacar> {
    const respuesta = await como(token, 'get', `${RUTA}?porPagina=50`).expect(200);
    return (respuesta.body as PaginaPedidosPorEmpacar).pedidos.find(function (pedido) {
      return pedido.numero === numero;
    }) as PedidoPorEmpacar;
  }

  function estados(pedido: PedidoPorEmpacar) {
    return pedido.lineas.map(function (linea) {
      return [linea.varianteId, linea.empacada];
    });
  }

  async function crearUsuario(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Líneas e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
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
    await limpiarUsuarios();
    tokens.dueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokens.encargada = await entrar('3000000001');
    tokens.empacador = await entrar('3000000002');
    tokens.distribuidor = await entrar('3000000003');
    tokens.cliente = await entrar('3000000004');
    idEmpacador = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000002') })
    ).id;
    escoba = await lineaDe('P-001', 1);
    toalla = await lineaDe('P-007', 2);
    respaldos = await prisma.variante.findMany({
      where: { id: { in: [escoba.varianteId, toalla.varianteId] } },
      select: { id: true, stockActual: true, stockReservado: true },
    });
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    for (const respaldo of respaldos) {
      await prisma.variante.update({
        where: { id: respaldo.id },
        data: { stockActual: respaldo.stockActual, stockReservado: respaldo.stockReservado },
      });
    }
    await limpiarUsuarios();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('persistencia', function () {
    it('un pedido recién facturado llega con todas sus líneas sin empacar', async function () {
      const pedido = await crearFacturado();

      expect(estados(await enLista(pedido.numero))).toEqual([
        [escoba.varianteId, false],
        [toalla.varianteId, false],
      ]);
    });

    it('marcar una línea queda guardado con quién y cuándo, y se ve desde otra sesión', async function () {
      const otro = await crearUsuario('01', 'empacador');
      const pedido = await crearFacturado();
      const antes = Date.now();

      const respuesta = await marcar(pedido.numero, toalla.varianteId, true).expect(200);

      expect(estados(respuesta.body as PedidoPorEmpacar)).toEqual([
        [escoba.varianteId, false],
        [toalla.varianteId, true],
      ]);
      expect(estados(await enLista(pedido.numero, otro.token))).toEqual([
        [escoba.varianteId, false],
        [toalla.varianteId, true],
      ]);
      const [lineaEscoba, lineaToalla] = await lineasEnBase(pedido.id);
      expect(lineaToalla).toMatchObject({ empacada: true, empacadaPorId: idEmpacador });
      expect(lineaToalla.fechaEmpacada?.getTime()).toBeGreaterThanOrEqual(antes - 1000);
      expect(lineaEscoba).toMatchObject({
        empacada: false,
        empacadaPorId: null,
        fechaEmpacada: null,
      });
    });

    it('desmarcar vuelve a dejarla pendiente y borra quién y cuándo', async function () {
      const pedido = await crearFacturado();
      await marcar(pedido.numero, escoba.varianteId, true).expect(200);

      await marcar(pedido.numero, escoba.varianteId, false).expect(200);

      expect((await lineasEnBase(pedido.id))[0]).toMatchObject({
        empacada: false,
        empacadaPorId: null,
        fechaEmpacada: null,
      });
    });

    it('marcar no cambia el stock ni la reserva, ni el estado del pedido', async function () {
      const pedido = await crearFacturado();
      const antes = await prisma.variante.findMany({
        where: { id: { in: [escoba.varianteId, toalla.varianteId] } },
        orderBy: { id: 'asc' },
      });

      await marcar(pedido.numero, escoba.varianteId, true).expect(200);
      await marcar(pedido.numero, toalla.varianteId, true).expect(200);

      const despues = await prisma.variante.findMany({
        where: { id: { in: [escoba.varianteId, toalla.varianteId] } },
        orderBy: { id: 'asc' },
      });
      expect(
        despues.map(function (variante) {
          return [variante.stockActual, variante.stockReservado];
        }),
      ).toEqual(
        antes.map(function (variante) {
          return [variante.stockActual, variante.stockReservado];
        }),
      );
      expect((await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } })).estado).toBe(
        'facturado',
      );
    });
  });

  describe('completar el empaque', function () {
    it('con líneas pendientes responde 409 con los productos que faltan y no empaca', async function () {
      const pedido = await crearFacturado();
      await marcar(pedido.numero, escoba.varianteId, true).expect(200);

      const respuesta = await empacar(pedido.numero).expect(409);

      const cuerpo = respuesta.body as ErrorLineasSinEmpacar;
      expect(cuerpo.message).toBe('Faltan productos por empacar');
      expect(
        cuerpo.lineas.map(function (linea) {
          return linea.varianteId;
        }),
      ).toEqual([toalla.varianteId]);
      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } })).toMatchObject({
        estado: 'facturado',
        empacadorId: null,
      });
    });

    it('con todas las líneas marcadas empaca, y después ya no se pueden cambiar', async function () {
      const pedido = await crearFacturado();
      await marcar(pedido.numero, escoba.varianteId, true).expect(200);
      await marcar(pedido.numero, toalla.varianteId, true).expect(200);

      await empacar(pedido.numero).expect(200);

      const respuesta = await marcar(pedido.numero, escoba.varianteId, false).expect(409);
      expect((respuesta.body as { message: string }).message).toBe(
        'Solo se puede marcar el empaque de productos en pedidos listos para empacar',
      );
      expect(
        (await lineasEnBase(pedido.id)).every(function (linea) {
          return linea.empacada;
        }),
      ).toBe(true);
    });
  });

  describe('validaciones y estados', function () {
    it('una variante que no está en el pedido responde 404 sin tocar las líneas', async function () {
      const pedido = await crearFacturado([escoba]);

      const respuesta = await marcar(pedido.numero, toalla.varianteId, true).expect(404);

      expect((respuesta.body as { message: string }).message).toBe(
        'El producto no pertenece a este pedido',
      );
      expect((await lineasEnBase(pedido.id))[0].empacada).toBe(false);
    });

    it('una línea de otro pedido no se puede marcar desde este', async function () {
      const uno = await crearFacturado([escoba]);
      const otro = await crearFacturado([toalla]);

      await marcar(uno.numero, toalla.varianteId, true).expect(404);

      expect((await lineasEnBase(otro.id))[0].empacada).toBe(false);
    });

    it.each([
      ['un número de pedido inválido', 'abc', 1, true, 400],
      ['una variante inválida', 1, 'abc', true, 400],
      ['empacada ausente', 1, 1, undefined, 400],
      ['empacada como texto', 1, 1, 'si', 400],
    ])('rechaza %s', async function (_caso, numero, variante, empacada, estado) {
      await marcar(numero, variante, empacada).expect(estado);
    });

    it('un pedido inexistente responde 404', async function () {
      await marcar(99999999, escoba.varianteId, true).expect(404);
    });

    it.each(['pendiente', 'empacado', 'en_reparto', 'entregado', 'cancelado'] as const)(
      'en un pedido %s responde 409 sin cambiar sus líneas',
      async function (estado) {
        const pedido = await crearFacturado([escoba]);
        await prisma.pedido.update({ where: { id: pedido.id }, data: { estado } });

        await marcar(pedido.numero, escoba.varianteId, true).expect(409);

        expect((await lineasEnBase(pedido.id))[0].empacada).toBe(false);
      },
    );
  });

  describe('permisos', function () {
    it.each(['dueno', 'encargada', 'distribuidor', 'cliente'])(
      'el %s recibe 403',
      async function (quien) {
        const pedido = await crearFacturado([escoba]);

        await marcar(pedido.numero, escoba.varianteId, true, tokens[quien]).expect(403);

        expect((await lineasEnBase(pedido.id))[0].empacada).toBe(false);
      },
    );

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer())
        .put(`${RUTA}/1/lineas/1`)
        .send({ empacada: true })
        .expect(401);
    });

    it('un permiso concedido permite marcar y uno quitado lo impide', async function () {
      const concedido = await crearUsuario('02', 'distribuidor');
      const quitado = await crearUsuario('03', 'empacador');
      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: concedido.id,
            permiso: 'empaque.gestionar',
            tipo: 'concedido',
            asignadoPorId: idEmpacador,
          },
          {
            usuarioId: quitado.id,
            permiso: 'empaque.gestionar',
            tipo: 'quitado',
            asignadoPorId: idEmpacador,
          },
        ],
      });
      const pedido = await crearFacturado([escoba]);

      await marcar(pedido.numero, escoba.varianteId, true, quitado.token).expect(403);
      await marcar(pedido.numero, escoba.varianteId, true, concedido.token).expect(200);

      expect((await lineasEnBase(pedido.id))[0]).toMatchObject({
        empacada: true,
        empacadaPorId: concedido.id,
      });
    });
  });

  describe('concurrencia', function () {
    it('dos empacadores marcando líneas distintas a la vez dejan ambas marcadas', async function () {
      const otro = await crearUsuario('04', 'empacador');
      for (let ronda = 0; ronda < 3; ronda++) {
        const pedido = await crearFacturado();

        const respuestas = await Promise.all([
          marcar(pedido.numero, escoba.varianteId, true),
          marcar(pedido.numero, toalla.varianteId, true, otro.token),
        ]);

        expect(
          respuestas.map(function (respuesta) {
            return respuesta.status;
          }),
        ).toEqual([200, 200]);
        expect(
          (await lineasEnBase(pedido.id)).every(function (linea) {
            return linea.empacada;
          }),
        ).toBe(true);
      }
    });

    it('desmarcar y completar a la vez nunca deja un pedido empacado con líneas pendientes', async function () {
      for (let ronda = 0; ronda < 5; ronda++) {
        const pedido = await crearFacturado();
        await marcar(pedido.numero, escoba.varianteId, true).expect(200);
        await marcar(pedido.numero, toalla.varianteId, true).expect(200);

        const [desmarque, empaque] = await Promise.all([
          marcar(pedido.numero, toalla.varianteId, false),
          empacar(pedido.numero),
        ]);

        const fila = await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
        const lineas = await lineasEnBase(pedido.id);
        if (fila.estado === 'empacado') {
          expect(empaque.status).toBe(200);
          expect(desmarque.status).toBe(409);
          expect(
            lineas.every(function (linea) {
              return linea.empacada;
            }),
          ).toBe(true);
        } else {
          expect(fila.estado).toBe('facturado');
          expect(desmarque.status).toBe(200);
          expect(empaque.status).toBe(409);
          expect(lineas[1].empacada).toBe(false);
        }
      }
    });
  });
});
