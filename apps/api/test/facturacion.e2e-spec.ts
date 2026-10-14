import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  ErrorPedidoFacturado,
  ErrorVersionPedido,
  FacturaEmpleado,
  PedidoCliente,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { calcularVencimiento } from './../src/ventas/facturas/facturas.service';
import { clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Facturación (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let tokenEncargada: string;
  let tokenDistribuidor: string;
  let tokenEmpacador: string;
  let tokenCliente: string;
  let idEscoba: number;
  let respaldo: EstadoVariante;
  const idsPedidos = new Set<number>();
  const respuestas: unknown[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function llamar(
    metodo: 'get' | 'post' | 'put',
    token: string,
    ruta: string,
    cuerpo?: object,
  ) {
    const peticion = request(app.getHttpServer())
      [metodo](`/api/ventas${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    const respuesta = cuerpo ? await peticion.send(cuerpo) : await peticion;
    respuestas.push(respuesta.body);
    return respuesta;
  }

  async function crearPedido(cantidad = 1): Promise<DetallePedidoEmpleado> {
    const creado = await llamar('post', tokenCliente, '/pedidos', {
      lineas: [{ varianteId: idEscoba, cantidad, precioEsperado: 9900 }],
      claveIdempotencia: randomUUID(),
    });
    expect(creado.status).toBe(201);
    const pedido = creado.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    return detalle(pedido.numero);
  }

  async function detalle(numero: number): Promise<DetallePedidoEmpleado> {
    const respuesta = await llamar('get', tokenEncargada, `/pedidos/${numero}`);
    expect(respuesta.status).toBe(200);
    return respuesta.body as DetallePedidoEmpleado;
  }

  function facturar(token: string, pedido: DetallePedidoEmpleado, cuerpo: object = {}) {
    return llamar('post', token, `/pedidos/${pedido.numero}/facturar`, {
      formaPago: 'contado',
      versionEsperada: pedido.version,
      ...cuerpo,
    });
  }

  async function mayorNumero(): Promise<number> {
    const resultado = await prisma.factura.aggregate({ _max: { numero: true } });
    return resultado._max.numero ?? 0;
  }

  async function reservado(): Promise<number> {
    return (await prisma.variante.findUniqueOrThrow({ where: { id: idEscoba } })).stockReservado;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = app.get(PrismaService);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    const escoba = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    idEscoba = escoba.id;
    respaldo = {
      id: escoba.id,
      stockActual: escoba.stockActual,
      stockReservado: escoba.stockReservado,
    };
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.variante.update({
      where: { id: respaldo.id },
      data: { stockActual: respaldo.stockActual, stockReservado: respaldo.stockReservado },
    });
  });

  afterAll(async function () {
    await app.close();
  });

  it('factura de contado y financiada a 30 días: números consecutivos, total y saldo, pedido facturado, reserva intacta', async function () {
    const contado = await crearPedido(2);
    const financiado = await crearPedido(3);
    const base = await mayorNumero();
    const reservadoAntes = await reservado();
    const movimientosAntes = await prisma.movimientoInventario.count();

    const primera = await facturar(tokenEncargada, contado);
    const segunda = await facturar(tokenEncargada, financiado, {
      formaPago: 'financiado',
      plazoDias: 30,
    });

    expect(primera.status).toBe(201);
    expect(segunda.status).toBe(201);
    const facturaContado = primera.body as FacturaEmpleado;
    const facturaFinanciada = segunda.body as FacturaEmpleado;
    expect(facturaContado).toMatchObject({
      numero: base + 1,
      formaPago: 'contado',
      plazoDias: null,
      fechaVencimiento: null,
      total: 2 * 9900,
      saldo: 2 * 9900,
      estado: 'pendiente',
      pedido: { numero: contado.numero, estado: 'facturado' },
      cliente: { nombre: 'Cliente de prueba', tieneCuenta: true },
    });
    expect(facturaFinanciada).toMatchObject({
      numero: base + 2,
      formaPago: 'financiado',
      plazoDias: 30,
      total: 3 * 9900,
      saldo: 3 * 9900,
    });
    expect(facturaFinanciada.fechaVencimiento).toBe(
      calcularVencimiento(new Date(facturaFinanciada.fecha), 30).toISOString(),
    );
    const actualizado = await detalle(contado.numero);
    expect(actualizado.estado).toBe('facturado');
    expect(actualizado.version).toBe(facturaContado.pedido.version);
    expect(actualizado.factura).toMatchObject({ numero: base + 1, formaPago: 'contado' });
    expect(await reservado()).toBe(reservadoAntes);
    expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
  });

  it('el cliente ve la factura en su detalle y ya no puede editar ni cancelar el pedido', async function () {
    const pedido = await crearPedido(1);
    const facturada = (
      await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        plazoDias: 15,
      })
    ).body as FacturaEmpleado;

    const visto = await llamar('get', tokenCliente, `/mis-pedidos/${pedido.numero}`);
    const delCliente = visto.body as DetallePedidoCliente;
    expect(delCliente.estado).toBe('facturado');
    expect(delCliente.factura).toEqual({
      numero: facturada.numero,
      fecha: facturada.fecha,
      formaPago: 'financiado',
      plazoDias: 15,
      fechaVencimiento: facturada.fechaVencimiento,
      total: 9900,
      saldo: 9900,
      estado: 'pendiente',
    });

    const edicion = await llamar('put', tokenCliente, `/mis-pedidos/${pedido.numero}`, {
      lineas: [{ varianteId: idEscoba, cantidad: 2, precioEsperado: 9900 }],
      versionEsperada: delCliente.version,
    });
    const cancelacion = await llamar(
      'post',
      tokenCliente,
      `/mis-pedidos/${pedido.numero}/cancelar`,
      {
        versionEsperada: delCliente.version,
      },
    );
    expect(edicion.status).toBe(409);
    expect(edicion.body).toMatchObject({
      message: 'Este pedido ya fue facturado y no se puede editar',
    });
    expect(cancelacion.status).toBe(409);
    expect(cancelacion.body).toMatchObject({
      message: 'Este pedido ya fue facturado; para cancelarlo hay que anular su factura',
    });
  });

  it('10 facturaciones simultáneas de pedidos distintos toman 10 números consecutivos', async function () {
    const pedidos: DetallePedidoEmpleado[] = [];
    for (let indice = 0; indice < 10; indice++) {
      pedidos.push(await crearPedido(1));
    }
    const base = await mayorNumero();

    const resultados = await Promise.all(
      pedidos.map(function (pedido, indice) {
        return facturar(
          tokenEncargada,
          pedido,
          indice % 2 === 0 ? {} : { formaPago: 'financiado', plazoDias: 30 },
        );
      }),
    );

    expect(
      resultados.map(function (respuesta) {
        return respuesta.status;
      }),
    ).toEqual(Array(10).fill(201));
    const numeros = resultados
      .map(function (respuesta) {
        return (respuesta.body as FacturaEmpleado).numero;
      })
      .sort(function (a, b) {
        return a - b;
      });
    expect(numeros).toEqual(
      Array.from({ length: 10 }, function (_valor, indice) {
        return base + 1 + indice;
      }),
    );
  });

  it('una facturación que falla dentro de la transacción no consume número', async function () {
    const fallido = await crearPedido(1);
    const siguiente = await crearPedido(1);
    const base = await mayorNumero();

    const vieja = await facturar(tokenEncargada, fallido, {
      versionEsperada: '2020-01-01T00:00:00.000Z',
    });
    expect(vieja.status).toBe(409);
    const conflicto = vieja.body as ErrorVersionPedido<DetallePedidoEmpleado>;
    expect(conflicto.message).toBe(
      'El pedido cambió mientras lo editabas. Recárgalo para ver la versión actual.',
    );
    expect(conflicto.pedido).toMatchObject({ numero: fallido.numero, version: fallido.version });

    const correcta = await facturar(tokenEncargada, siguiente);
    expect((correcta.body as FacturaEmpleado).numero).toBe(base + 1);
  });

  it('facturar dos veces con los mismos datos responde 200 con la misma factura; con otros, 409', async function () {
    const pedido = await crearPedido(1);
    const datos = { formaPago: 'financiado', plazoDias: 30 };

    const primera = await facturar(tokenEncargada, pedido, datos);
    const repetida = await facturar(tokenEncargada, pedido, datos);
    const distinta = await facturar(tokenEncargada, pedido, { formaPago: 'contado' });

    expect(primera.status).toBe(201);
    expect(repetida.status).toBe(200);
    expect(repetida.body).toEqual(primera.body);
    expect(distinta.status).toBe(409);
    expect(distinta.body as ErrorPedidoFacturado).toEqual({
      statusCode: 409,
      message: 'Este pedido ya fue facturado',
      error: 'Conflict',
      factura: primera.body as FacturaEmpleado,
    });
    expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(1);
  });

  it.each([
    [{ formaPago: 'contado', plazoDias: 15 }, 'Una factura de contado no lleva plazo'],
    [
      { formaPago: 'financiado' },
      'El plazo en días es obligatorio cuando la factura es financiada',
    ],
  ])('%j responde 400 con un mensaje claro', async function (cuerpo, mensaje) {
    const pedido = await crearPedido(1);

    const respuesta = await facturar(tokenEncargada, pedido, cuerpo);

    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toMatchObject({ message: mensaje });
    expect((await detalle(pedido.numero)).estado).toBe('pendiente');
  });

  it.each([
    [{ formaPago: 'financiado', plazoDias: 0 }],
    [{ formaPago: 'financiado', plazoDias: 366 }],
    [{ formaPago: 'financiado', plazoDias: 1.5 }],
    [{ formaPago: 'credito' }],
  ])('%j no pasa la validación de formato', async function (cuerpo) {
    const pedido = await crearPedido(1);

    expect((await facturar(tokenEncargada, pedido, cuerpo)).status).toBe(400);
  });

  it('un pedido cancelado responde 409', async function () {
    const pedido = await crearPedido(1);
    const cancelado = await llamar('post', tokenEncargada, `/pedidos/${pedido.numero}/cancelar`, {
      motivo: 'Prueba de facturación',
      versionEsperada: pedido.version,
    });

    const respuesta = await facturar(tokenEncargada, cancelado.body as DetallePedidoEmpleado);

    expect(respuesta.status).toBe(409);
    expect(respuesta.body).toMatchObject({
      message: 'Este pedido fue cancelado y no se puede facturar',
    });
  });

  it('distribuidor, empacador y cliente reciben 403; sin sesión, 401', async function () {
    const pedido = await crearPedido(1);

    for (const token of [tokenDistribuidor, tokenEmpacador, tokenCliente]) {
      expect((await facturar(token, pedido)).status).toBe(403);
    }
    await request(app.getHttpServer())
      .post(`/api/ventas/pedidos/${pedido.numero}/facturar`)
      .send({ formaPago: 'contado', versionEsperada: pedido.version })
      .expect(401);
    expect((await detalle(pedido.numero)).estado).toBe('pendiente');
  });

  it('un pedido inexistente responde 404', async function () {
    const respuesta = await llamar('post', tokenEncargada, '/pedidos/999999/facturar', {
      formaPago: 'contado',
      versionEsperada: '2026-10-14T15:00:00.000Z',
    });

    expect(respuesta.status).toBe(404);
  });

  it('ninguna respuesta incluye claves de costo', function () {
    expect(respuestas.length).toBeGreaterThan(40);
    for (const cuerpo of respuestas) {
      expect(clavesConCosto(cuerpo)).toEqual([]);
    }
  });
});
