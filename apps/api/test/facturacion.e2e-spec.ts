import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  ErrorPedidoFacturado,
  DetalleFacturaInterna,
  ErrorVersionPedido,
  FacturaEmpleado,
  PaginaFacturas,
  PedidoCliente,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona, sumarDias } from './../src/comun/fechas/zona-horaria';
import { calcularVencimiento } from './../src/ventas/facturas/facturas.service';
import { FacturasRepository } from './../src/ventas/facturas/facturas.repository';
import { clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Facturación (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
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

  async function cuotasGuardadas(facturaId: number) {
    return (
      await prisma.facturaCuota.findMany({ where: { facturaId }, orderBy: { numero: 'asc' } })
    ).map(function (cuota) {
      return {
        numero: cuota.numero,
        fecha: cuota.fecha.toISOString(),
        vencimiento: cuota.vencimiento.toISOString(),
        monto: cuota.monto.toNumber(),
      };
    });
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
    prisma = clientePropietario();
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
    jest.restoreAllMocks();
    await prisma.facturaCuota.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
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
    expect(await prisma.facturaCuota.count({ where: { factura: { pedidoId: contado.id } } })).toBe(
      0,
    );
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

  describe('plan de cuotas', function () {
    const PLAN_MENSUAL = { periodicidad: 'mensual', numeroCuotas: 3, fechaInicio: '2030-01-31' };

    it('una factura financiada con plan guarda el plan, calcula el calendario y vence con la última cuota', async function () {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: PLAN_MENSUAL,
      });

      expect(respuesta.status).toBe(201);
      const factura = respuesta.body as FacturaEmpleado;
      expect(factura.planCuotas).toEqual({
        ...PLAN_MENSUAL,
        cuotas: [
          { numero: 1, fecha: '2030-01-31', vencimiento: '2030-02-01T04:59:59.999Z', monto: 3300 },
          { numero: 2, fecha: '2030-02-28', vencimiento: '2030-03-01T04:59:59.999Z', monto: 3300 },
          { numero: 3, fecha: '2030-03-31', vencimiento: '2030-04-01T04:59:59.999Z', monto: 3300 },
        ],
      });
      expect(factura.fechaVencimiento).toBe('2030-04-01T04:59:59.999Z');
      expect(factura).toMatchObject({ formaPago: 'financiado', total: 9900, saldo: 9900 });
      const guardada = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: factura.numero } },
      });
      expect(guardada).toMatchObject({
        periodicidadCuotas: 'mensual',
        numeroCuotas: 3,
        fechaInicioCuotas: new Date('2030-01-31T05:00:00.000Z'),
        fechaVencimiento: new Date('2030-04-01T04:59:59.999Z'),
      });
      expect(guardada.saldo.toString()).toBe('9900');
      expect(await cuotasGuardadas(guardada.id)).toEqual([
        {
          numero: 1,
          fecha: '2030-01-31T05:00:00.000Z',
          vencimiento: '2030-02-01T04:59:59.999Z',
          monto: 3300,
        },
        {
          numero: 2,
          fecha: '2030-02-28T05:00:00.000Z',
          vencimiento: '2030-03-01T04:59:59.999Z',
          monto: 3300,
        },
        {
          numero: 3,
          fecha: '2030-03-31T05:00:00.000Z',
          vencimiento: '2030-04-01T04:59:59.999Z',
          monto: 3300,
        },
      ]);
    });

    it('guarda las cuotas con los mismos montos y vencimientos del calendario de la respuesta', async function () {
      const pedido = await crearPedido(7);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: { periodicidad: 'quincenal', numeroCuotas: 4, fechaInicio: '2030-12-20' },
      });

      expect(respuesta.status).toBe(201);
      const factura = respuesta.body as FacturaEmpleado;
      const guardada = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: factura.numero } },
      });
      const cuotas = await cuotasGuardadas(guardada.id);
      expect(
        cuotas.map(function (cuota) {
          return { numero: cuota.numero, vencimiento: cuota.vencimiento, monto: cuota.monto };
        }),
      ).toEqual(
        factura.planCuotas?.cuotas.map(function (cuota) {
          return { numero: cuota.numero, vencimiento: cuota.vencimiento, monto: cuota.monto };
        }),
      );
      expect(
        cuotas.reduce(function (suma, cuota) {
          return suma + cuota.monto * 100;
        }, 0),
      ).toBe(factura.total * 100);
      expect(
        cuotas.map(function (cuota) {
          return cuota.fecha;
        }),
      ).toEqual([
        '2030-12-20T05:00:00.000Z',
        '2031-01-04T05:00:00.000Z',
        '2031-01-19T05:00:00.000Z',
        '2031-02-03T05:00:00.000Z',
      ]);
    });

    it('si la transacción falla después de crear la factura no quedan cuotas ni factura, y el pedido se puede facturar de nuevo', async function () {
      const pedido = await crearPedido(1);
      const repositorio = app.get(FacturasRepository, { strict: false });
      const original = repositorio.crear.bind(repositorio);
      const espia = jest
        .spyOn(repositorio, 'crear')
        .mockImplementationOnce(async function (tx, datos) {
          const creada = await original(tx, datos);
          expect(await tx.facturaCuota.count({ where: { facturaId: creada.id } })).toBe(3);
          throw new Error('fallo simulado después de crear la factura');
        });
      const datos = { formaPago: 'financiado', planCuotas: PLAN_MENSUAL };
      const totalCuotas = await prisma.facturaCuota.count();

      const fallida = await facturar(tokenEncargada, pedido, datos);

      expect(fallida.status).toBe(500);
      expect(espia).toHaveBeenCalledTimes(1);
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(0);
      expect(await prisma.facturaCuota.count()).toBe(totalCuotas);
      expect((await detalle(pedido.numero)).estado).toBe('pendiente');

      const correcta = await facturar(tokenEncargada, pedido, datos);

      expect(correcta.status).toBe(201);
      const guardada = await prisma.factura.findUniqueOrThrow({ where: { pedidoId: pedido.id } });
      expect(await cuotasGuardadas(guardada.id)).toHaveLength(3);
    });

    it('el detalle devuelve el plan con el calendario y el listado no lo incluye', async function () {
      const pedido = await crearPedido(1);
      const creada = (
        await facturar(tokenEncargada, pedido, {
          formaPago: 'financiado',
          planCuotas: { periodicidad: 'quincenal', numeroCuotas: 7, fechaInicio: '2030-12-20' },
        })
      ).body as FacturaEmpleado;

      const detalleFactura = await llamar('get', tokenEncargada, `/facturas/${creada.numero}`);
      const listado = await llamar('get', tokenEncargada, '/facturas?porPagina=50');

      expect(detalleFactura.status).toBe(200);
      const plan = (detalleFactura.body as DetalleFacturaInterna).planCuotas;
      expect(plan).toMatchObject({
        ...creada.planCuotas,
        cuotas: creada.planCuotas?.cuotas.map(function (cuota) {
          return { ...cuota, saldo: cuota.monto, porCobrar: cuota.monto, estado: 'pendiente' };
        }),
      });
      expect(
        plan?.cuotas.map(function (cuota) {
          return [cuota.fecha, cuota.monto];
        }),
      ).toEqual([
        ['2030-12-20', 1414.28],
        ['2031-01-04', 1414.28],
        ['2031-01-19', 1414.28],
        ['2031-02-03', 1414.28],
        ['2031-02-18', 1414.28],
        ['2031-03-05', 1414.28],
        ['2031-03-20', 1414.32],
      ]);
      expect((detalleFactura.body as DetalleFacturaInterna).fechaVencimiento).toBe(
        '2031-03-21T04:59:59.999Z',
      );
      const enListado = (listado.body as PaginaFacturas).facturas.find(function (factura) {
        return factura.numero === creada.numero;
      });
      expect(enListado).toBeDefined();
      expect(enListado).not.toHaveProperty('planCuotas');
    });

    it('acepta hasta 120 cuotas', async function () {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: { periodicidad: 'mensual', numeroCuotas: 120, fechaInicio: '2030-01-31' },
      });

      expect(respuesta.status).toBe(201);
      expect((respuesta.body as FacturaEmpleado).planCuotas?.cuotas).toHaveLength(120);
      expect((respuesta.body as FacturaEmpleado).fechaVencimiento).toBe('2040-01-01T04:59:59.999Z');
      const guardada = await prisma.factura.findUniqueOrThrow({ where: { pedidoId: pedido.id } });
      const cuotas = await cuotasGuardadas(guardada.id);
      expect(cuotas).toHaveLength(120);
      expect(cuotas[119].vencimiento).toBe('2040-01-01T04:59:59.999Z');
    });

    it('facturar otra vez con el mismo plan responde 200; con otro plan o sin plan, 409', async function () {
      const pedido = await crearPedido(1);
      const datos = { formaPago: 'financiado', planCuotas: PLAN_MENSUAL };

      const primera = await facturar(tokenEncargada, pedido, datos);
      const repetida = await facturar(tokenEncargada, pedido, datos);
      const otroPlan = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: { ...PLAN_MENSUAL, numeroCuotas: 4 },
      });
      const sinPlan = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        plazoDias: 30,
      });

      expect(primera.status).toBe(201);
      expect(repetida.status).toBe(200);
      expect(repetida.body).toEqual(primera.body);
      expect(otroPlan.status).toBe(409);
      expect(sinPlan.status).toBe(409);
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(1);
      expect(await prisma.facturaCuota.count({ where: { factura: { pedidoId: pedido.id } } })).toBe(
        3,
      );
    });

    it('sin plan, el flujo de plazo en días sigue igual y la respuesta trae plan nulo', async function () {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        plazoDias: 30,
      });

      expect(respuesta.status).toBe(201);
      const factura = respuesta.body as FacturaEmpleado;
      expect(factura).toMatchObject({ plazoDias: 30, planCuotas: null });
      const guardada = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: factura.numero } },
      });
      expect(guardada).toMatchObject({
        periodicidadCuotas: null,
        numeroCuotas: null,
        fechaInicioCuotas: null,
      });
      expect(await cuotasGuardadas(guardada.id)).toEqual([]);
      expect(
        (
          (await llamar('get', tokenEncargada, `/facturas/${factura.numero}`))
            .body as DetalleFacturaInterna
        ).planCuotas,
      ).toBeNull();
    });

    it.each([
      [
        'un plan en contado',
        { formaPago: 'contado', planCuotas: PLAN_MENSUAL },
        'Solo una factura financiada puede tener plan de cuotas',
      ],
      [
        'un plan junto con plazo en días',
        { formaPago: 'financiado', plazoDias: 30, planCuotas: PLAN_MENSUAL },
        'Una factura con plan de cuotas no lleva plazo en días: el vencimiento es el de la última cuota',
      ],
    ])('rechaza %s con un mensaje claro', async function (_caso, cuerpo, mensaje) {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, cuerpo);

      expect(respuesta.status).toBe(400);
      expect(respuesta.body).toMatchObject({ message: mensaje });
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(0);
      expect((await detalle(pedido.numero)).estado).toBe('pendiente');
    });

    it.each([
      [
        'sin periodicidad',
        { numeroCuotas: 3, fechaInicio: '2026-01-31' },
        'La periodicidad de las cuotas es obligatoria',
      ],
      [
        'sin número de cuotas',
        { periodicidad: 'mensual', fechaInicio: '2026-01-31' },
        'El número de cuotas es obligatorio',
      ],
      [
        'sin fecha de inicio',
        { periodicidad: 'mensual', numeroCuotas: 3 },
        'La fecha de inicio de las cuotas es obligatoria',
      ],
      [
        'periodicidad semanal',
        { ...PLAN_MENSUAL, periodicidad: 'semanal' },
        'La periodicidad de las cuotas debe ser quincenal o mensual',
      ],
      [
        '0 cuotas',
        { ...PLAN_MENSUAL, numeroCuotas: 0 },
        'El número de cuotas debe ser un entero entre 1 y 120',
      ],
      [
        '121 cuotas',
        { ...PLAN_MENSUAL, numeroCuotas: 121 },
        'El número de cuotas debe ser un entero entre 1 y 120',
      ],
      [
        'cuotas con decimales',
        { ...PLAN_MENSUAL, numeroCuotas: 1.5 },
        'El número de cuotas debe ser un entero entre 1 y 120',
      ],
      [
        '30 de febrero',
        { ...PLAN_MENSUAL, fechaInicio: '2026-02-30' },
        'La fecha de inicio de las cuotas no es una fecha válida',
      ],
      [
        '29 de febrero no bisiesto',
        { ...PLAN_MENSUAL, fechaInicio: '2027-02-29' },
        'La fecha de inicio de las cuotas no es una fecha válida',
      ],
      [
        'fecha sin ceros',
        { ...PLAN_MENSUAL, fechaInicio: '2026-1-5' },
        'La fecha de inicio de las cuotas debe tener el formato AAAA-MM-DD',
      ],
      [
        'fecha con hora',
        { ...PLAN_MENSUAL, fechaInicio: '2026-01-31T10:00:00Z' },
        'La fecha de inicio de las cuotas debe tener el formato AAAA-MM-DD',
      ],
    ])('rechaza un plan %s sin crear la factura', async function (_caso, planCuotas, mensaje) {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas,
      });

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string[] }).message).toContain(mensaje);
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(0);
    });

    it('rechaza una fecha de inicio anterior al día de emisión sin crear la factura', async function () {
      const pedido = await crearPedido(1);
      const ayer = sumarDias(fechaEnZona(new Date()), -1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: { ...PLAN_MENSUAL, fechaInicio: ayer },
      });

      expect(respuesta.status).toBe(400);
      expect(respuesta.body).toMatchObject({
        message:
          'La fecha de inicio de las cuotas no puede ser anterior al día de emisión de la factura',
      });
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(0);
      expect((await detalle(pedido.numero)).estado).toBe('pendiente');
    });

    it('rechaza un plan que no es un objeto', async function () {
      const pedido = await crearPedido(1);

      const respuesta = await facturar(tokenEncargada, pedido, {
        formaPago: 'financiado',
        planCuotas: 'mensual',
      });

      expect(respuesta.status).toBe(400);
      expect(await prisma.factura.count({ where: { pedidoId: pedido.id } })).toBe(0);
    });
  });

  it('ninguna respuesta incluye claves de costo', function () {
    expect(respuestas.length).toBeGreaterThan(40);
    for (const cuerpo of respuestas) {
      expect(clavesConCosto(cuerpo)).toEqual([]);
    }
  });
});
