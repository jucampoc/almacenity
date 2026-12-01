import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { CobroFactura, MedioPago, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const VENCIDA = { fecha: '2026-01-05T05:00:00.000Z', vencimiento: '2026-01-06T04:59:59.999Z' };
const FUTURA_1 = { fecha: '2031-02-07T05:00:00.000Z', vencimiento: '2031-02-08T04:59:59.999Z' };
const FUTURA_2 = { fecha: '2031-03-09T05:00:00.000Z', vencimiento: '2031-03-10T04:59:59.999Z' };
const FUTURA_3 = { fecha: '2031-04-11T05:00:00.000Z', vencimiento: '2031-04-12T04:59:59.999Z' };

interface CuotaGuardada {
  fecha: string;
  vencimiento: string;
  monto: string;
}

describe('Cobro de una factura con estado de cuotas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let token: string;
  let idEncargada: number;
  let idDistribuidor: number;
  let idCliente: number;
  let idVariante: number;
  const pedidos = new Set<number>();

  async function crearFactura(cuotas: CuotaGuardada[] | null) {
    const total = cuotas
      ? cuotas.reduce(function (suma, cuota) {
          return suma + Number(cuota.monto);
        }, 0)
      : 30000;
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: idDistribuidor,
        total,
        fechaEntrega: new Date(),
        detalles: {
          create: { varianteId: idVariante, cantidad: 3, precioUnitario: 10000, costoUnitario: 0 },
        },
      },
      include: { detalles: true },
    });
    pedidos.add(pedido.id);
    const maximo = await prisma.factura.aggregate({ _max: { numero: true } });
    const factura = await prisma.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: cuotas ? 'financiado' : 'contado',
        fechaVencimiento: cuotas ? new Date(cuotas[cuotas.length - 1].vencimiento) : null,
        periodicidadCuotas: cuotas ? 'mensual' : null,
        numeroCuotas: cuotas ? 12 : null,
        fechaInicioCuotas: cuotas ? new Date('2030-01-10T05:00:00.000Z') : null,
        total,
        saldo: total,
        cuotas: cuotas
          ? {
              create: cuotas.map(function (cuota, indice) {
                return {
                  numero: indice + 1,
                  fecha: new Date(cuota.fecha),
                  vencimiento: new Date(cuota.vencimiento),
                  monto: cuota.monto,
                };
              }),
            }
          : undefined,
      },
    });
    return { id: factura.id, numero: factura.numero, detalleId: pedido.detalles[0].id };
  }

  function pagar(facturaId: number, monto: string, medio: MedioPago, confirmado: boolean) {
    return prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId,
        monto,
        medio,
        recibidoPorId: idDistribuidor,
        confirmado,
        confirmadoPorId: confirmado ? idEncargada : null,
      },
    });
  }

  function acreditar(pedidoDetalleId: number, monto: string) {
    return prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId,
        cantidad: 1,
        motivo: 'Llegó dañada',
        estado: 'aprobada',
        montoCredito: monto,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
  }

  async function cobro(numero: number) {
    return (
      await request(app.getHttpServer())
        .get(`/api/finanzas/facturas/${numero}/cobro`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body as CobroFactura;
  }

  function estados(cuerpo: CobroFactura) {
    return cuerpo.planCuotas?.cuotas.map(function (cuota) {
      return [
        cuota.numero,
        cuota.monto,
        cuota.pagado,
        cuota.credito,
        cuota.enVerificacion,
        cuota.saldo,
        cuota.porCobrar,
        cuota.vencida,
        cuota.estado,
      ];
    });
  }

  async function limpiar() {
    const ids = [...pedidos];
    const factura = { pedidoId: { in: ids } };
    await prisma.devolucion.deleteMany({ where: { pedidoDetalle: { pedidoId: { in: ids } } } });
    await prisma.pago.deleteMany({ where: { factura } });
    await prisma.facturaCuota.deleteMany({ where: { factura } });
    await prisma.factura.deleteMany({ where: factura });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    token = (
      (
        await request(app.getHttpServer())
          .post('/api/seguridad/iniciar-sesion')
          .send({ telefono: '3000000001', contrasena: CONTRASENA_SEMILLA })
          .expect(200)
      ).body as RespuestaInicioSesion
    ).tokenAcceso;
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idVariante = (await prisma.variante.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  it('una factura sin plan devuelve planCuotas null y conserva los demás campos', async function () {
    const factura = await crearFactura(null);

    const cuerpo = await cobro(factura.numero);

    expect(cuerpo).toMatchObject({
      numero: factura.numero,
      total: 30000,
      saldo: 30000,
      pagosPendientes: 0,
      disponible: 30000,
      totalAbonado: 0,
      pagos: [],
      planCuotas: null,
    });
  });

  it('marca vencida la cuota pasada sin pagos, deja pendientes las siguientes y toma fechas y montos guardados', async function () {
    const factura = await crearFactura([
      { ...VENCIDA, monto: '5000.25' },
      { ...FUTURA_1, monto: '7000.5' },
      { ...FUTURA_2, monto: '8000' },
    ]);

    const cuerpo = await cobro(factura.numero);

    expect(cuerpo.planCuotas).toMatchObject({
      periodicidad: 'mensual',
      numeroCuotas: 12,
      fechaInicio: '2030-01-10',
    });
    expect(cuerpo.planCuotas?.cuotas[0]).toEqual({
      numero: 1,
      fecha: '2026-01-05',
      vencimiento: VENCIDA.vencimiento,
      monto: 5000.25,
      pagado: 0,
      credito: 0,
      enVerificacion: 0,
      saldo: 5000.25,
      porCobrar: 5000.25,
      vencida: true,
      estado: 'vencida',
    });
    expect(estados(cuerpo)?.slice(1)).toEqual([
      [2, 7000.5, 0, 0, 0, 7000.5, 7000.5, false, 'pendiente'],
      [3, 8000, 0, 0, 0, 8000, 8000, false, 'pendiente'],
    ]);
    expect(cuerpo.planCuotas?.cuotas[1].fecha).toBe('2031-02-07');
    expect(cuerpo.planCuotas?.referencia).toEqual({
      numero: 1,
      fecha: '2026-01-05',
      vencimiento: VENCIDA.vencimiento,
      monto: 5000.25,
      saldo: 5000.25,
      porCobrar: 5000.25,
    });
  });

  it('un pago confirmado menor que la cuota la deja parcial y es la referencia con su resto', async function () {
    const factura = await crearFactura([
      { ...FUTURA_1, monto: '10000' },
      { ...FUTURA_2, monto: '10000' },
    ]);
    await pagar(factura.id, '2500.75', 'efectivo', true);

    const cuerpo = await cobro(factura.numero);

    expect(estados(cuerpo)).toEqual([
      [1, 10000, 2500.75, 0, 0, 7499.25, 7499.25, false, 'parcial'],
      [2, 10000, 0, 0, 0, 10000, 10000, false, 'pendiente'],
    ]);
    expect(cuerpo.planCuotas?.referencia).toMatchObject({
      numero: 1,
      monto: 10000,
      saldo: 7499.25,
      porCobrar: 7499.25,
    });
  });

  it('con varias cuotas, salta la cubierta por crédito y la reservada por transferencia; el efectivo pendiente no reserva', async function () {
    const factura = await crearFactura([
      { ...FUTURA_1, monto: '10000' },
      { ...FUTURA_2, monto: '10000' },
      { ...FUTURA_3, monto: '10000' },
    ]);
    await pagar(factura.id, '6000', 'transferencia', true);
    await acreditar(factura.detalleId, '4000');
    await pagar(factura.id, '10000', 'transferencia', false);
    await pagar(factura.id, '3000', 'efectivo', false);

    const cuerpo = await cobro(factura.numero);

    expect(estados(cuerpo)).toEqual([
      [1, 10000, 6000, 4000, 0, 0, 0, false, 'cubierta'],
      [2, 10000, 0, 0, 10000, 10000, 0, false, 'en_verificacion'],
      [3, 10000, 0, 0, 0, 10000, 10000, false, 'pendiente'],
    ]);
    expect(cuerpo.planCuotas?.referencia).toEqual({
      numero: 3,
      fecha: '2031-04-11',
      vencimiento: FUTURA_3.vencimiento,
      monto: 10000,
      saldo: 10000,
      porCobrar: 10000,
    });
    expect(cuerpo.pagosPendientes).toBe(13000);
    expect(JSON.stringify(cuerpo)).not.toMatch(/devoluci|montoCredito/i);
  });

  it('si las transferencias pendientes reservan todo lo que falta la referencia es null', async function () {
    const factura = await crearFactura([
      { ...FUTURA_1, monto: '10000' },
      { ...FUTURA_2, monto: '10000' },
    ]);
    await pagar(factura.id, '10000', 'transferencia', true);
    await pagar(factura.id, '10000', 'transferencia', false);

    const cuerpo = await cobro(factura.numero);

    expect(
      estados(cuerpo)?.map(function (fila) {
        return fila[8];
      }),
    ).toEqual(['pagada', 'en_verificacion']);
    expect(cuerpo.planCuotas?.referencia).toBeNull();
  });
});
