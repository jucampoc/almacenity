import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  ErrorPrecioCambiado,
  ErrorStockInsuficiente,
  LineaSolicitudPedido,
  PedidoCliente,
  RespuestaInicioSesion,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Prisma } from './../src/generated/prisma/client';
import { clavesConCosto } from './detector-claves';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_PEDIDOS = '/api/ventas/pedidos';
const TELEFONO_SEGUNDO_CLIENTE = '3059880001';
const CODIGOS = ['P-001', 'P-002', 'P-003', 'P-005', 'P-006'];

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
  costoPromedio: Prisma.Decimal;
}

describe('Pedidos del cliente (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenCliente: string;
  let tokenSegundoCliente: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let clienteSemillaId: number;
  const variantes: Record<string, number> = {};
  const respaldo = new Map<number, EstadoVariante>();
  const idsPedidos = new Set<number>();
  const idsPrecios: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function pedir(
    token: string,
    lineas: LineaSolicitudPedido[],
    clave: string = randomUUID(),
  ) {
    const respuesta = await request(app.getHttpServer())
      .post(RUTA_PEDIDOS)
      .set('Authorization', `Bearer ${token}`)
      .send({ lineas, claveIdempotencia: clave });
    if (respuesta.status === 200 || respuesta.status === 201) {
      idsPedidos.add((respuesta.body as PedidoCliente).id);
    }
    return respuesta;
  }

  async function estado(id: number): Promise<EstadoVariante> {
    const variante = await prisma.variante.findUniqueOrThrow({ where: { id } });
    return {
      id,
      stockActual: variante.stockActual,
      stockReservado: variante.stockReservado,
      costoPromedio: variante.costoPromedio,
    };
  }

  async function catalogo(ids: number[]): Promise<Map<number, VarianteCarrito>> {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/catalogo/variantes?ids=${ids.join(',')}`)
      .expect(200);
    return new Map(
      (respuesta.body as VarianteCarrito[]).map(function (variante) {
        return [variante.varianteId, variante];
      }),
    );
  }

  async function linea(codigo: string, cantidad: number): Promise<LineaSolicitudPedido> {
    const varianteId = variantes[codigo];
    const precio = (await catalogo([varianteId])).get(varianteId)?.precio as number;
    return { varianteId, cantidad, precioEsperado: precio };
  }

  async function reservados(): Promise<Record<string, number>> {
    const resultado: Record<string, number> = {};
    for (const codigo of Object.keys(variantes)) {
      resultado[codigo] = (await estado(variantes[codigo])).stockReservado;
    }
    return resultado;
  }

  async function fijarStock(codigo: string, stockActual: number, stockReservado = 0) {
    await prisma.variante.update({
      where: { id: variantes[codigo] },
      data: { stockActual, stockReservado },
    });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenCliente = await entrar('3000000004');
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    clienteSemillaId = (
      await prisma.cliente.findFirstOrThrow({ where: { usuario: { telefono: '3000000004' } } })
    ).id;

    const registro = await request(app.getHttpServer())
      .post('/api/seguridad/registro')
      .send({
        nombre: 'Segundo cliente E2E',
        telefono: TELEFONO_SEGUNDO_CLIENTE,
        direccion: 'Calle 2 # 2-02',
        contrasena: CONTRASENA_SEMILLA,
      })
      .expect(201);
    tokenSegundoCliente = (registro.body as RespuestaInicioSesion).tokenAcceso;

    for (const codigo of CODIGOS) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      variantes[codigo] = variante.id;
      respaldo.set(variante.id, await estado(variante.id));
    }
  });

  afterAll(async function () {
    const ids = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    await prisma.precio.deleteMany({ where: { id: { in: idsPrecios } } });
    for (const guardado of respaldo.values()) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: {
          stockActual: guardado.stockActual,
          stockReservado: guardado.stockReservado,
          costoPromedio: guardado.costoPromedio,
        },
      });
    }
    await prisma.cliente.deleteMany({ where: { telefono: TELEFONO_SEGUNDO_CLIENTE } });
    await prisma.usuario.deleteMany({ where: { telefono: TELEFONO_SEGUNDO_CLIENTE } });
    await app.close();
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    for (const guardado of respaldo.values()) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: { stockActual: guardado.stockActual, stockReservado: guardado.stockReservado },
      });
    }
  });

  describe('creación', function () {
    it('un pedido de 2 líneas queda pendiente, reserva exactamente y reduce el disponible del catálogo', async function () {
      const escoba = await estado(variantes['P-001']);
      const olla = await estado(variantes['P-003']);
      const antes = await catalogo([escoba.id, olla.id]);
      const movimientosAntes = await prisma.movimientoInventario.count();

      const respuesta = await pedir(tokenCliente, [
        await linea('P-001', 2),
        await linea('P-003', 1),
      ]);

      expect(respuesta.status).toBe(201);
      const pedido = respuesta.body as PedidoCliente;
      expect(pedido.estado).toBe('pendiente');
      expect(Number.isInteger(pedido.numero) && pedido.numero > 0).toBe(true);
      expect(pedido.total).toBe(2 * 9900 + 42000);
      expect(pedido.lineas).toEqual([
        {
          varianteId: escoba.id,
          codigo: 'P-001',
          nombre: 'Escoba plástica',
          variante: null,
          cantidad: 2,
          precioUnitario: 9900,
          subtotal: 19800,
        },
        {
          varianteId: olla.id,
          codigo: 'P-003',
          nombre: 'Olla de aluminio 20 cm',
          variante: null,
          cantidad: 1,
          precioUnitario: 42000,
          subtotal: 42000,
        },
      ]);
      expect(await estado(escoba.id)).toMatchObject({
        stockActual: escoba.stockActual,
        stockReservado: escoba.stockReservado + 2,
      });
      expect(await estado(olla.id)).toMatchObject({
        stockActual: olla.stockActual,
        stockReservado: olla.stockReservado + 1,
      });
      expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
      const despues = await catalogo([escoba.id, olla.id]);
      expect(despues.get(escoba.id)?.disponible).toBe(
        (antes.get(escoba.id)?.disponible as number) - 2,
      );
      expect(despues.get(olla.id)?.disponible).toBe((antes.get(olla.id)?.disponible as number) - 1);

      const guardado = await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
      expect(guardado).toMatchObject({
        clienteId: clienteSemillaId,
        estado: 'pendiente',
        origen: 'persona',
        distribuidorId: null,
      });
      expect(guardado.total.toNumber()).toBe(61800);
    });

    it('pedido_detalles guarda precio y costo, pero la respuesta no tiene claves de costo', async function () {
      const escoba = await estado(variantes['P-001']);
      const olla = await estado(variantes['P-003']);

      const respuesta = await pedir(tokenCliente, [
        await linea('P-001', 1),
        await linea('P-003', 2),
      ]);

      expect(respuesta.status).toBe(201);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
      const detalles = await prisma.pedidoDetalle.findMany({
        where: { pedidoId: (respuesta.body as PedidoCliente).id },
        orderBy: { id: 'asc' },
      });
      expect(
        detalles.map(function (detalle) {
          return [
            detalle.varianteId,
            detalle.cantidad,
            detalle.precioUnitario.toString(),
            detalle.costoUnitario.toString(),
          ];
        }),
      ).toEqual([
        [escoba.id, 1, '9900', escoba.costoPromedio.toString()],
        [olla.id, 2, '42000', olla.costoPromedio.toString()],
      ]);
    });

    it('guarda la nota recortada y el creador del pedido', async function () {
      const lineas = [await linea('P-001', 1)];
      const respuesta = await request(app.getHttpServer())
        .post(RUTA_PEDIDOS)
        .set('Authorization', `Bearer ${tokenCliente}`)
        .send({
          lineas,
          nota: '  Entregar en la tarde  ',
          claveIdempotencia: randomUUID(),
        })
        .expect(201);
      const pedido = respuesta.body as PedidoCliente;
      idsPedidos.add(pedido.id);

      expect(pedido.nota).toBe('Entregar en la tarde');
      const guardado = await prisma.pedido.findUniqueOrThrow({
        where: { id: pedido.id },
        include: { creadoPor: true },
      });
      expect(guardado.creadoPor.telefono).toBe('3000000004');
    });
  });

  describe('conflictos', function () {
    it('stock insuficiente en 2 líneas responde 409 con ambas y no reserva nada', async function () {
      await fijarStock('P-002', 3, 1);
      const antes = await reservados();

      const respuesta = await pedir(tokenCliente, [
        await linea('P-001', 1),
        await linea('P-002', 3),
        await linea('P-006', 11),
      ]);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body as ErrorStockInsuficiente).toEqual({
        statusCode: 409,
        message: 'Algunos productos no tienen stock suficiente',
        error: 'Conflict',
        lineas: [
          {
            varianteId: variantes['P-002'],
            nombre: 'Trapero de algodón',
            solicitado: 3,
            disponible: 2,
            motivo: 'stock',
          },
          {
            varianteId: variantes['P-006'],
            nombre: 'Cortina de baño',
            solicitado: 11,
            disponible: 10,
            motivo: 'stock',
          },
        ],
      });
      expect(await reservados()).toEqual(antes);
      expect(await prisma.pedido.count({ where: { id: { in: [...idsPedidos] } } })).toBe(0);
    });

    it('un producto inactivo responde 409 con motivo no_disponible', async function () {
      const productoId = (
        await prisma.variante.findUniqueOrThrow({ where: { id: variantes['P-006'] } })
      ).productoId;
      const lineaCortina = await linea('P-006', 1);
      await prisma.producto.update({ where: { id: productoId }, data: { activo: false } });
      try {
        const respuesta = await pedir(tokenCliente, [lineaCortina]);

        expect(respuesta.status).toBe(409);
        expect((respuesta.body as ErrorStockInsuficiente).lineas).toEqual([
          {
            varianteId: variantes['P-006'],
            nombre: 'Cortina de baño',
            solicitado: 1,
            disponible: 0,
            motivo: 'no_disponible',
          },
        ]);
      } finally {
        await prisma.producto.update({ where: { id: productoId }, data: { activo: true } });
      }
    });

    it('un precio cambiado entre el carrito y el pedido responde 409 con la línea y no reserva nada', async function () {
      const lineaCanasta = await linea('P-005', 1);
      const lineaEscoba = await linea('P-001', 1);
      const variante = await prisma.variante.findUniqueOrThrow({
        where: { id: variantes['P-005'] },
        include: { producto: { include: { precios: true } } },
      });
      const nuevo = await prisma.precio.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: variante.productoId,
          precio: 16500,
          vigenteDesde: new Date(Date.now() - 1000),
          usuarioId: variante.producto.precios[0].usuarioId,
        },
      });
      idsPrecios.push(nuevo.id);
      const antes = await reservados();

      const respuesta = await pedir(tokenCliente, [lineaEscoba, lineaCanasta]);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body as ErrorPrecioCambiado).toEqual({
        statusCode: 409,
        message: 'El precio de algunos productos cambió',
        error: 'Conflict',
        lineas: [
          {
            varianteId: variantes['P-005'],
            nombre: 'Canasta organizadora',
            precioEsperado: 15000,
            precioActual: 16500,
          },
        ],
      });
      expect(await reservados()).toEqual(antes);
      await prisma.precio.delete({ where: { id: nuevo.id } });
      idsPrecios.pop();
    });
  });

  describe('idempotencia', function () {
    it('la misma clave dos veces devuelve el mismo pedido y reserva una sola vez', async function () {
      const escoba = await estado(variantes['P-001']);
      const clave = randomUUID();
      const lineas = [await linea('P-001', 3)];

      const primera = await pedir(tokenCliente, lineas, clave);
      const segunda = await pedir(tokenCliente, lineas, clave);

      expect(primera.status).toBe(201);
      expect(segunda.status).toBe(200);
      expect(segunda.body).toEqual(primera.body);
      expect((await estado(escoba.id)).stockReservado).toBe(escoba.stockReservado + 3);
      expect(await prisma.pedido.count({ where: { claveIdempotencia: clave } })).toBe(1);
    });

    it('dos peticiones simultáneas con la misma clave crean un solo pedido', async function () {
      const escoba = await estado(variantes['P-001']);
      const clave = randomUUID();
      const lineas = [await linea('P-001', 2)];

      const respuestas = await Promise.all([
        pedir(tokenCliente, lineas, clave),
        pedir(tokenCliente, lineas, clave),
        pedir(tokenCliente, lineas, clave),
      ]);

      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      expect(estados).toEqual([200, 200, 201]);
      const ids = new Set(
        respuestas.map(function (respuesta) {
          return (respuesta.body as PedidoCliente).id;
        }),
      );
      expect(ids.size).toBe(1);
      expect(await prisma.pedido.count({ where: { claveIdempotencia: clave } })).toBe(1);
      expect((await estado(escoba.id)).stockReservado).toBe(escoba.stockReservado + 2);
    });

    it('la clave de un pedido creado por otro usuario responde 409', async function () {
      const clave = randomUUID();
      const lineas = [await linea('P-001', 1)];
      await pedir(tokenCliente, lineas, clave);

      const respuesta = await pedir(tokenSegundoCliente, lineas, clave);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({
        message: 'La clave de idempotencia ya se usó en otro pedido',
      });
    });
  });

  describe('concurrencia', function () {
    it('dos clientes piden a la vez las últimas unidades: exactamente uno lo logra', async function () {
      await fijarStock('P-002', 3, 1);
      const lineas = [await linea('P-002', 2)];

      const respuestas = await Promise.all([
        pedir(tokenCliente, lineas),
        pedir(tokenSegundoCliente, lineas),
      ]);

      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      expect(estados).toEqual([201, 409]);
      const fallida = respuestas.find(function (respuesta) {
        return respuesta.status === 409;
      });
      expect((fallida?.body as ErrorStockInsuficiente).lineas).toEqual([
        {
          varianteId: variantes['P-002'],
          nombre: 'Trapero de algodón',
          solicitado: 2,
          disponible: 0,
          motivo: 'stock',
        },
      ]);
      expect(await estado(variantes['P-002'])).toMatchObject({ stockActual: 3, stockReservado: 3 });
    });

    it('con 10 peticiones simultáneas por 1 unidad y 4 disponibles se reservan exactamente 4', async function () {
      await fijarStock('P-006', 4);
      const lineas = [await linea('P-006', 1)];

      const respuestas = await Promise.all(
        Array.from({ length: 10 }, function (_valor, indice) {
          return pedir(indice % 2 === 0 ? tokenCliente : tokenSegundoCliente, lineas);
        }),
      );

      const exitosas = respuestas.filter(function (respuesta) {
        return respuesta.status === 201;
      });
      const rechazadas = respuestas.filter(function (respuesta) {
        return respuesta.status === 409;
      });
      expect(exitosas).toHaveLength(4);
      expect(rechazadas).toHaveLength(6);
      const final = await estado(variantes['P-006']);
      expect(final).toMatchObject({ stockActual: 4, stockReservado: 4 });
      expect(final.stockReservado).toBeLessThanOrEqual(final.stockActual);
    });

    it('una salida posterior no puede invadir lo reservado', async function () {
      await fijarStock('P-002', 3);
      await pedir(tokenCliente, [await linea('P-002', 2)]).then(function (respuesta) {
        expect(respuesta.status).toBe(201);
      });
      const movimientosAntes = await prisma.movimientoInventario.count();

      const respuesta = await request(app.getHttpServer())
        .post('/api/inventario/movimientos/salidas')
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .send({ lineas: [{ varianteId: variantes['P-002'], cantidad: 2 }], motivo: 'Salida E2E' })
        .expect(400);

      expect((respuesta.body as { message: string }).message).toBe(
        'Solo hay 1 unidades disponibles de Trapero de algodón; 2 están reservadas para pedidos',
      );
      expect(await estado(variantes['P-002'])).toMatchObject({ stockActual: 3, stockReservado: 2 });
      expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
    });
  });

  describe('acceso y validación', function () {
    it.each([
      [
        'encargada',
        function () {
          return tokenEncargada;
        },
      ],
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
    ])('%s recibe 403', async function (_rol, token) {
      const respuesta = await pedir(token(), [await linea('P-001', 1)]);

      expect(respuesta.status).toBe(403);
    });

    it('sin sesión responde 401', async function () {
      const lineas = [await linea('P-001', 1)];
      await request(app.getHttpServer())
        .post(RUTA_PEDIDOS)
        .send({ lineas, claveIdempotencia: randomUUID() })
        .expect(401);
    });

    it('una variante repetida responde 400', async function () {
      const lineaEscoba = await linea('P-001', 1);

      const respuesta = await pedir(tokenCliente, [lineaEscoba, lineaEscoba]);

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string }).message).toBe(
        `La variante ${variantes['P-001']} aparece más de una vez en el pedido`,
      );
    });

    it('51 líneas responden 400', async function () {
      const lineas = Array.from({ length: 51 }, function (_valor, indice) {
        return { varianteId: indice + 1, cantidad: 1, precioEsperado: 1 };
      });

      const respuesta = await pedir(tokenCliente, lineas);

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string[] }).message).toEqual([
        'El pedido puede tener como máximo 50 líneas',
      ]);
    });

    it('una clave que no es UUID responde 400', async function () {
      const respuesta = await pedir(tokenCliente, [await linea('P-001', 1)], 'abc');

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string[] }).message).toEqual([
        'La clave de idempotencia debe ser un UUID v4',
      ]);
    });
  });
});
