import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  CobroFactura,
  PaginaHistorialCobros,
  RespuestaInicioSesion,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { limpiarExcepciones } from './excepciones-prueba';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const NOMBRE_CLIENTE_MOTIVO = 'Cliente Motivo Visible e2e';
const MENSAJE_CLAVE_REUTILIZADA =
  'La clave de idempotencia ya se usó en otro pago con datos distintos';

function mensajeMotivo(numero: number, pesos: string): RegExp {
  return new RegExp(
    `^El pago es menor que lo que falta por cobrar de la cuota ${numero} \\(\\$\\s${pesos.replace('.', '\\.')}\\); indica el motivo$`,
  );
}

describe('Motivo obligatorio al registrar un pago menor que la cuota (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let token: string;
  let idEncargada: number;
  let idCliente: number;
  let idVariante: number;
  const pedidos = new Set<number>();

  async function crearFactura(montos: number[] | null, clienteId = idCliente) {
    const total = montos
      ? montos.reduce(function (suma, monto) {
          return suma + monto;
        }, 0)
      : 20000;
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
          create: { varianteId: idVariante, cantidad: 2, precioUnitario: 10000, costoUnitario: 0 },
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
        formaPago: montos ? 'financiado' : 'contado',
        fechaVencimiento: montos ? new Date('2031-12-01T04:59:59.999Z') : null,
        periodicidadCuotas: montos ? 'mensual' : null,
        numeroCuotas: montos ? montos.length : null,
        fechaInicioCuotas: montos ? new Date('2031-01-01T05:00:00.000Z') : null,
        total,
        saldo: total,
        cuotas: montos
          ? {
              create: montos.map(function (monto, indice) {
                return {
                  numero: indice + 1,
                  fecha: new Date(Date.UTC(2031, indice, 1, 5)),
                  vencimiento: new Date(Date.UTC(2031, indice, 2, 4, 59, 59, 999)),
                  monto,
                };
              }),
            }
          : undefined,
      },
    });
    return { id: factura.id, numero: factura.numero, detalleId: pedido.detalles[0].id };
  }

  function registrar(numero: number, cuerpo: object) {
    return request(app.getHttpServer())
      .post(`/api/finanzas/facturas/${numero}/pagos`)
      .set('Authorization', `Bearer ${token}`)
      .send({ claveIdempotencia: randomUUID(), medio: 'transferencia', ...cuerpo });
  }

  function pagosDe(facturaId: number) {
    return prisma.pago.findMany({ where: { facturaId }, orderBy: { id: 'asc' } });
  }

  async function limpiar() {
    const ids = [...pedidos];
    const factura = { pedidoId: { in: ids } };
    await limpiarExcepciones();
    await prisma.devolucion.deleteMany({ where: { pedidoDetalle: { pedidoId: { in: ids } } } });
    await prisma.pago.deleteMany({ where: { factura } });
    await prisma.facturaCuota.deleteMany({ where: { factura } });
    await prisma.factura.deleteMany({ where: factura });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    pedidos.clear();
    await prisma.cliente.deleteMany({ where: { nombre: NOMBRE_CLIENTE_MOTIVO } });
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
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idVariante = (await prisma.variante.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  it('un pago parcial de la cuota con motivo se registra con el motivo recortado y la nota aparte', async function () {
    const factura = await crearFactura([10000, 10000]);

    const respuesta = await registrar(factura.numero, {
      monto: 4000,
      motivo: '  El cliente solo tenía la mitad  ',
      nota: 'Pagó en la tienda',
    }).expect(201);

    const [pago] = await pagosDe(factura.id);
    expect((respuesta.body as RespuestaRegistrarPago).pago.id).toBe(pago.id);
    expect(pago).toMatchObject({
      motivo: 'El cliente solo tenía la mitad',
      nota: 'Pagó en la tienda',
      confirmado: false,
      recibidoPorId: idEncargada,
    });
    expect(pago.monto.toString()).toBe('4000');
  });

  it.each([
    ['sin motivo', {}],
    ['con motivo nulo', { motivo: null }],
    ['con un motivo vacío', { motivo: '   ' }],
  ])('el mismo pago parcial %s responde 400 sin crear el pago', async function (_caso, cambios) {
    const factura = await crearFactura([10000, 10000]);

    const respuesta = await registrar(factura.numero, {
      monto: 4000,
      nota: 'Una nota no reemplaza el motivo',
      ...cambios,
    }).expect(400);

    expect((respuesta.body as { message: string }).message).toMatch(mensajeMotivo(1, '10.000'));
    expect(await pagosDe(factura.id)).toEqual([]);
  });

  it.each([
    ['exactamente lo que queda', 10000],
    ['más que la cuota', 12500.5],
  ])('un pago por %s de la cuota no exige motivo', async function (_caso, monto) {
    const factura = await crearFactura([10000, 10000]);

    await registrar(factura.numero, { monto, medio: 'efectivo' }).expect(201);

    const [pago] = await pagosDe(factura.id);
    expect(pago.motivo).toBeNull();
  });

  it('una factura sin plan no exige motivo para un pago parcial', async function () {
    const factura = await crearFactura(null);

    await registrar(factura.numero, { monto: 1000 }).expect(201);

    expect((await pagosDe(factura.id))[0].motivo).toBeNull();
  });

  it('pagos, créditos y transferencias previos reducen el por cobrar de la cuota de referencia', async function () {
    const factura = await crearFactura([10000, 10000]);
    await prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        monto: 6000,
        medio: 'efectivo',
        recibidoPorId: idEncargada,
        confirmado: true,
        confirmadoPorId: idEncargada,
      },
    });
    await prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: factura.detalleId,
        cantidad: 1,
        motivo: 'Llegó dañada',
        estado: 'aprobada',
        montoCredito: 1500,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
    await registrar(factura.numero, { monto: 1000, motivo: 'Abono por transferencia' }).expect(201);
    await prisma.factura.update({ where: { id: factura.id }, data: { saldo: 12500 } });

    const menor = await registrar(factura.numero, { monto: 1499.99, medio: 'efectivo' }).expect(
      400,
    );
    expect((menor.body as { message: string }).message).toMatch(mensajeMotivo(1, '1.500'));
    expect(await pagosDe(factura.id)).toHaveLength(2);

    await registrar(factura.numero, { monto: 1500, medio: 'efectivo' }).expect(201);

    const segunda = await registrar(factura.numero, { monto: 9999.99 }).expect(400);
    expect((segunda.body as { message: string }).message).toMatch(mensajeMotivo(2, '10.000'));
  });

  it('un reintento con el mismo motivo normalizado devuelve 200; con otro motivo o sin él, 409', async function () {
    const factura = await crearFactura([10000, 10000]);
    const cuerpo = {
      monto: 4000,
      medio: 'transferencia',
      motivo: 'Abono acordado',
      claveIdempotencia: randomUUID(),
    };
    const primera = await registrar(factura.numero, cuerpo).expect(201);

    const igual = await registrar(factura.numero, {
      ...cuerpo,
      motivo: '  Abono acordado ',
    }).expect(200);
    const otro = await registrar(factura.numero, { ...cuerpo, motivo: 'Otro motivo' }).expect(409);
    const sinMotivo = await registrar(factura.numero, { ...cuerpo, motivo: undefined }).expect(409);

    expect((igual.body as RespuestaRegistrarPago).pago).toEqual(
      (primera.body as RespuestaRegistrarPago).pago,
    );
    for (const conflicto of [otro, sinMotivo]) {
      expect((conflicto.body as { message: string }).message).toBe(MENSAJE_CLAVE_REUTILIZADA);
    }
    const pagos = await pagosDe(factura.id);
    expect(pagos).toHaveLength(1);
    expect(pagos[0].motivo).toBe('Abono acordado');
  });

  it('rechaza un motivo de más de 500 caracteres o que no es texto sin crear el pago', async function () {
    const factura = await crearFactura([10000, 10000]);

    for (const motivo of ['a'.repeat(501), 42]) {
      await registrar(factura.numero, { monto: 4000, motivo }).expect(400);
    }

    expect(await pagosDe(factura.id)).toEqual([]);
  });

  it('el motivo guardado llega separado de la nota en el registro, el cobro y el historial general; un pago antiguo responde motivo null', async function () {
    const cliente = await prisma.cliente.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        nombre: NOMBRE_CLIENTE_MOTIVO,
        telefono: '3990099001',
        direccion: 'Calle privada 1',
      },
    });
    const factura = await crearFactura([10000, 10000], cliente.id);
    const antiguo = await prisma.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId: factura.id,
        monto: 1000,
        medio: 'transferencia',
        recibidoPorId: idEncargada,
        nota: 'Pago anterior',
        fecha: new Date('2026-11-01T15:00:00.000Z'),
      },
    });

    const registro = await registrar(factura.numero, {
      monto: 3000,
      motivo: '  Abono acordado  ',
      nota: 'Consignó desde Bancolombia',
    }).expect(201);

    const pagoRegistrado = (registro.body as RespuestaRegistrarPago).pago;
    expect(pagoRegistrado).toMatchObject({ motivo: 'Abono acordado' });
    expect(Object.keys(pagoRegistrado).sort()).toEqual([
      'confirmado',
      'fecha',
      'id',
      'medio',
      'monto',
      'motivo',
    ]);

    const cobro = (
      await request(app.getHttpServer())
        .get(`/api/finanzas/facturas/${factura.numero}/cobro`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body as CobroFactura;
    expect(
      cobro.pagos.map(function (pago) {
        return [pago.id, pago.nota, pago.motivo];
      }),
    ).toEqual([
      [antiguo.id, 'Pago anterior', null],
      [pagoRegistrado.id, 'Consignó desde Bancolombia', 'Abono acordado'],
    ]);
    expect(Object.keys(cobro.pagos[1]).sort()).toEqual([
      'estado',
      'fecha',
      'id',
      'medio',
      'monto',
      'motivo',
      'nota',
      'recibidoPor',
    ]);

    const historial = (
      await request(app.getHttpServer())
        .get(`/api/finanzas/cobros/historial?busqueda=${encodeURIComponent(NOMBRE_CLIENTE_MOTIVO)}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body as PaginaHistorialCobros;
    expect(
      historial.pagos.map(function (pago) {
        return [pago.id, pago.nota, pago.motivo];
      }),
    ).toEqual([
      [pagoRegistrado.id, 'Consignó desde Bancolombia', 'Abono acordado'],
      [antiguo.id, 'Pago anterior', null],
    ]);
    expect(Object.keys(historial.pagos[0]).sort()).toEqual([
      'cliente',
      'estado',
      'factura',
      'fecha',
      'id',
      'medio',
      'monto',
      'motivo',
      'nota',
      'pedido',
      'recibidoPor',
    ]);
    const texto = JSON.stringify([registro.body, cobro, historial]);
    expect(texto).not.toContain('3990099001');
    expect(texto).not.toContain('Calle privada 1');
    expect(texto).not.toMatch(/clave|origen|confirmadoPor|cuadreId|recibidoPorId/i);
  });
});
