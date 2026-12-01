import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { DetallePedidoCliente, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA = '/api/ventas/mis-pedidos';
const TELEFONO_AJENO = '3990088001';
const NOTA_PRIVADA = 'Nota privada del cobro';
const MOTIVO_PRIVADO = 'Motivo privado del abono';

interface CuotaGuardada {
  fecha: string;
  vencimiento: string;
  monto: string;
}

describe('Plan de cuotas en el detalle de Mi pedido (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let token: string;
  let idCliente: number;
  let idEncargada: number;
  let idVariante: number;
  const pedidos = new Set<number>();

  async function crearPedidoFacturado(clienteId: number, cuotas: CuotaGuardada[] | null) {
    const total = cuotas
      ? cuotas.reduce(function (suma, cuota) {
          return suma + Number(cuota.monto);
        }, 0)
      : 15000;
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: idEncargada,
        total,
        fechaEntrega: new Date(),
        detalles: {
          create: {
            varianteId: idVariante,
            cantidad: 2,
            precioUnitario: total / 2,
            costoUnitario: 0,
          },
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
    return { pedido, factura };
  }

  function consultar(numero: number) {
    return request(app.getHttpServer())
      .get(`${RUTA}/${numero}`)
      .set('Authorization', `Bearer ${token}`);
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
    await prisma.cliente.deleteMany({ where: { telefono: TELEFONO_AJENO } });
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
          .send({ telefono: '3000000004', contrasena: CONTRASENA_SEMILLA })
          .expect(200)
      ).body as RespuestaInicioSesion
    ).tokenAcceso;
    idCliente = (
      await prisma.cliente.findFirstOrThrow({ where: { usuario: { telefono: '3000000004' } } })
    ).id;
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idVariante = (await prisma.variante.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  it('un pedido propio financiado devuelve las cuotas guardadas con su estado y sin pagos ni motivos', async function () {
    const { pedido, factura } = await crearPedidoFacturado(idCliente, [
      {
        fecha: '2026-01-05T05:00:00.000Z',
        vencimiento: '2026-01-06T04:59:59.999Z',
        monto: '10000.25',
      },
      {
        fecha: '2031-02-07T05:00:00.000Z',
        vencimiento: '2031-02-08T04:59:59.999Z',
        monto: '10000',
      },
      {
        fecha: '2031-03-09T05:00:00.000Z',
        vencimiento: '2031-03-10T04:59:59.999Z',
        monto: '10000',
      },
      {
        fecha: '2031-04-11T05:00:00.000Z',
        vencimiento: '2031-04-12T04:59:59.999Z',
        monto: '9999.75',
      },
    ]);
    const pago = {
      empresaId: EMPRESA_INICIAL_ID,
      facturaId: factura.id,
      recibidoPorId: idEncargada,
      nota: NOTA_PRIVADA,
      motivo: MOTIVO_PRIVADO,
    };
    await prisma.pago.create({
      data: {
        ...pago,
        monto: 8000.25,
        medio: 'efectivo',
        confirmado: true,
        confirmadoPorId: idEncargada,
      },
    });
    await prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Llegó dañada',
        estado: 'aprobada',
        montoCredito: 2000,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
    await prisma.pago.create({ data: { ...pago, monto: 10000, medio: 'transferencia' } });
    await prisma.pago.create({ data: { ...pago, monto: 3000, medio: 'transferencia' } });
    await prisma.pago.create({ data: { ...pago, monto: 500, medio: 'efectivo' } });

    const respuesta = await consultar(pedido.numero).expect(200);

    const cuerpo = respuesta.body as DetallePedidoCliente;
    expect(cuerpo.factura).toMatchObject({ numero: factura.numero, formaPago: 'financiado' });
    expect(cuerpo.planCuotas).toMatchObject({
      periodicidad: 'mensual',
      numeroCuotas: 12,
      fechaInicio: '2030-01-10',
    });
    expect(cuerpo.planCuotas?.cuotas).toEqual([
      {
        numero: 1,
        fecha: '2026-01-05',
        vencimiento: '2026-01-06T04:59:59.999Z',
        monto: 10000.25,
        pagado: 8000.25,
        credito: 2000,
        enVerificacion: 0,
        saldo: 0,
        porCobrar: 0,
        vencida: false,
        estado: 'cubierta',
      },
      {
        numero: 2,
        fecha: '2031-02-07',
        vencimiento: '2031-02-08T04:59:59.999Z',
        monto: 10000,
        pagado: 0,
        credito: 0,
        enVerificacion: 10000,
        saldo: 10000,
        porCobrar: 0,
        vencida: false,
        estado: 'en_verificacion',
      },
      {
        numero: 3,
        fecha: '2031-03-09',
        vencimiento: '2031-03-10T04:59:59.999Z',
        monto: 10000,
        pagado: 0,
        credito: 0,
        enVerificacion: 3000,
        saldo: 10000,
        porCobrar: 7000,
        vencida: false,
        estado: 'parcial',
      },
      {
        numero: 4,
        fecha: '2031-04-11',
        vencimiento: '2031-04-12T04:59:59.999Z',
        monto: 9999.75,
        pagado: 0,
        credito: 0,
        enVerificacion: 0,
        saldo: 9999.75,
        porCobrar: 9999.75,
        vencida: false,
        estado: 'pendiente',
      },
    ]);
    expect(Object.keys(cuerpo.planCuotas ?? {}).sort()).toEqual([
      'cuotas',
      'fechaInicio',
      'numeroCuotas',
      'periodicidad',
    ]);
    expect(respuesta.text).not.toContain(NOTA_PRIVADA);
    expect(respuesta.text).not.toContain(MOTIVO_PRIVADO);
    expect(respuesta.text).not.toContain('Llegó dañada');
    expect(respuesta.text).not.toMatch(/"pagos"|recibidoPor|montoCredito|devoluciones|referencia/);
  });

  it('una cuota pasada con resto sin reservar figura vencida', async function () {
    const { pedido } = await crearPedidoFacturado(idCliente, [
      { fecha: '2026-01-05T05:00:00.000Z', vencimiento: '2026-01-06T04:59:59.999Z', monto: '5000' },
      { fecha: '2031-02-07T05:00:00.000Z', vencimiento: '2031-02-08T04:59:59.999Z', monto: '5000' },
    ]);

    const cuerpo = (await consultar(pedido.numero).expect(200)).body as DetallePedidoCliente;

    expect(
      cuerpo.planCuotas?.cuotas.map(function (cuota) {
        return [cuota.numero, cuota.porCobrar, cuota.vencida, cuota.estado];
      }),
    ).toEqual([
      [1, 5000, true, 'vencida'],
      [2, 5000, false, 'pendiente'],
    ]);
  });

  it('un pedido propio facturado sin plan devuelve la factura con planCuotas null', async function () {
    const { pedido, factura } = await crearPedidoFacturado(idCliente, null);

    const cuerpo = (await consultar(pedido.numero).expect(200)).body as DetallePedidoCliente;

    expect(cuerpo.factura).toMatchObject({ numero: factura.numero, formaPago: 'contado' });
    expect(cuerpo.planCuotas).toBeNull();
  });

  it('el pedido financiado de otro cliente responde 404 igual que uno inexistente', async function () {
    const ajeno = await prisma.cliente.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        nombre: 'Cliente ajeno cuotas',
        telefono: TELEFONO_AJENO,
        direccion: 'Calle 1',
      },
    });
    const { pedido } = await crearPedidoFacturado(ajeno.id, [
      { fecha: '2031-02-07T05:00:00.000Z', vencimiento: '2031-02-08T04:59:59.999Z', monto: '5000' },
    ]);

    const respuesta = await consultar(pedido.numero).expect(404);
    const inexistente = await consultar(999999).expect(404);

    expect(respuesta.body).toEqual(inexistente.body);
    expect(respuesta.text).not.toMatch(/cuotas|Cliente ajeno/);
  });
});
