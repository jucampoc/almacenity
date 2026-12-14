import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  DetalleFacturaInterna,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PedidoCliente,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

describe('Detalle de factura con estado de cuotas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idEscoba: number;
  let respaldo: { stockActual: number; stockReservado: number };
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function llamar(metodo: 'get' | 'post', token: string, ruta: string, cuerpo?: object) {
    const peticion = request(app.getHttpServer())
      [metodo](`/api/ventas${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  }

  async function facturar(cantidad: number, cuerpo: object) {
    const creado = await llamar('post', tokenCliente, '/pedidos', {
      lineas: [{ varianteId: idEscoba, cantidad, precioEsperado: 9900 }],
      claveIdempotencia: randomUUID(),
    }).expect(201);
    const pedido = creado.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    const detalle = (await llamar('get', tokenEncargada, `/pedidos/${pedido.numero}`).expect(200))
      .body as DetallePedidoEmpleado;
    const factura = (
      await llamar('post', tokenEncargada, `/pedidos/${pedido.numero}/facturar`, {
        versionEsperada: detalle.version,
        ...cuerpo,
      }).expect(201)
    ).body as FacturaEmpleado;
    return {
      ...factura,
      registro: await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: factura.numero } },
        include: { pedido: { include: { detalles: true } } },
      }),
    };
  }

  function pago(
    facturaId: number,
    monto: number,
    medio: 'efectivo' | 'transferencia',
    confirmado: boolean,
  ) {
    return prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId,
        monto,
        medio,
        recibidoPorId: idEncargada,
        confirmado,
        confirmadoPorId: confirmado ? idEncargada : null,
      },
    });
  }

  async function detalleDe(numero: number) {
    return (await llamar('get', tokenEncargada, `/facturas/${numero}`).expect(200))
      .body as DetalleFacturaInterna;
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
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    const escoba = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    idEscoba = escoba.id;
    respaldo = { stockActual: escoba.stockActual, stockReservado: escoba.stockReservado };
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    const factura = { pedidoId: { in: ids } };
    await prisma.devolucion.deleteMany({ where: { pedidoDetalle: { pedidoId: { in: ids } } } });
    await prisma.pago.deleteMany({ where: { factura } });
    await prisma.facturaCuota.deleteMany({ where: { factura } });
    await prisma.factura.deleteMany({ where: factura });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.variante.update({ where: { id: idEscoba }, data: respaldo });
  });

  afterAll(async function () {
    await app.close();
  });

  it('reparte pagos confirmados, créditos y transferencias pendientes sobre las cuotas guardadas', async function () {
    const factura = await facturar(5, {
      formaPago: 'financiado',
      planCuotas: { periodicidad: 'mensual', numeroCuotas: 5, fechaInicio: '2030-01-10' },
    });
    const id = factura.registro.id;
    await pago(id, 9900, 'efectivo', true);
    await pago(id, 4000, 'transferencia', true);
    await prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: factura.registro.pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Llegó dañada',
        estado: 'aprobada',
        montoCredito: 5900,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
    await prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: factura.registro.pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Pendiente de revisar',
        montoCredito: 0,
      },
    });
    await pago(id, 9900, 'transferencia', false);
    await pago(id, 1000, 'transferencia', false);
    await prisma.factura.update({ where: { id }, data: { saldo: 49500 - 9900 - 4000 - 5900 } });

    const detalle = await detalleDe(factura.numero);

    expect(detalle.planCuotas).toMatchObject({
      periodicidad: 'mensual',
      numeroCuotas: 5,
      fechaInicio: '2030-01-10',
    });
    expect(
      detalle.planCuotas?.cuotas.map(function (cuota) {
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
      }),
    ).toEqual([
      [1, 9900, 9900, 0, 0, 0, 0, false, 'pagada'],
      [2, 9900, 4000, 5900, 0, 0, 0, false, 'cubierta'],
      [3, 9900, 0, 0, 9900, 9900, 0, false, 'en_verificacion'],
      [4, 9900, 0, 0, 1000, 9900, 8900, false, 'parcial'],
      [5, 9900, 0, 0, 0, 9900, 9900, false, 'pendiente'],
    ]);
    expect(detalle.planCuotas?.cuotas[0]).toEqual({
      ...factura.planCuotas?.cuotas[0],
      pagado: 9900,
      credito: 0,
      enVerificacion: 0,
      saldo: 0,
      porCobrar: 0,
      vencida: false,
      estado: 'pagada',
    });
    expect(detalle).toMatchObject({ saldo: 29700, total: 49500 });
    expect(JSON.stringify(detalle)).not.toMatch(/devoluci|montoCredito|telefono|direccion/i);
  });

  it('usa las fechas y montos guardados aunque difieran del plan, y marca vencida la cuota con resto sin reservar', async function () {
    const factura = await facturar(2, {
      formaPago: 'financiado',
      planCuotas: { periodicidad: 'quincenal', numeroCuotas: 2, fechaInicio: '2030-06-01' },
    });
    const id = factura.registro.id;
    await prisma.facturaCuota.update({
      where: { facturaId_numero: { facturaId: id, numero: 1 } },
      data: {
        fecha: new Date('2026-01-05T05:00:00.000Z'),
        vencimiento: new Date('2026-01-06T04:59:59.999Z'),
        monto: '5000.25',
      },
    });
    await prisma.facturaCuota.update({
      where: { facturaId_numero: { facturaId: id, numero: 2 } },
      data: { monto: '14799.75' },
    });
    await pago(id, 3000, 'transferencia', false);
    await pago(id, 1000, 'efectivo', false);

    const detalle = await detalleDe(factura.numero);

    expect(detalle.planCuotas?.cuotas).toEqual([
      {
        numero: 1,
        fecha: '2026-01-05',
        vencimiento: '2026-01-06T04:59:59.999Z',
        monto: 5000.25,
        pagado: 0,
        credito: 0,
        enVerificacion: 3000,
        saldo: 5000.25,
        porCobrar: 2000.25,
        vencida: true,
        estado: 'vencida',
      },
      {
        numero: 2,
        fecha: '2030-06-16',
        vencimiento: '2030-06-17T04:59:59.999Z',
        monto: 14799.75,
        pagado: 0,
        credito: 0,
        enVerificacion: 0,
        saldo: 14799.75,
        porCobrar: 14799.75,
        vencida: false,
        estado: 'pendiente',
      },
    ]);
    expect(factura.planCuotas?.cuotas[0]).toMatchObject({ fecha: '2030-06-01', monto: 9900 });
  });

  it('una factura sin plan conserva planCuotas null', async function () {
    const factura = await facturar(1, { formaPago: 'financiado', plazoDias: 30 });

    expect((await detalleDe(factura.numero)).planCuotas).toBeNull();
  });
});
