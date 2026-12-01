import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { EstadoFactura, MedioPago } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import { numeroPedidoNuevo } from './numeracion-prueba';

const SQL_MIGRACION = readFileSync(
  join(
    __dirname,
    '..',
    'prisma',
    'migrations',
    '20261126120000_efectivo_sin_cuadre',
    'migration.sql',
  ),
  'utf8',
);

class Revertir extends Error {}

interface DatosFactura {
  total?: string | number;
  saldo?: string | number;
  estado?: EstadoFactura;
}

interface DatosPago {
  monto: string | number;
  medio?: MedioPago;
  recibidoPorId?: number;
  confirmadoPorId?: number | null;
  cuadreId?: number | null;
}

describe('Migración del efectivo sin cuadre (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let idDueno: number;
  let idEncargada: number;
  let idDistribuidor: number;
  let idCliente: number;
  let idVariante: number;

  function migrar(tx: Transaccion) {
    return tx.$executeRawUnsafe(SQL_MIGRACION);
  }

  async function enTransaccionRevertida(operacion: (tx: Transaccion) => Promise<void>) {
    await expect(
      prisma.$transaction(
        async function (tx) {
          await tx.$executeRawUnsafe(
            `UPDATE "pagos" SET "cuadre_id" = NULL WHERE NOT "confirmado" AND "cuadre_id" IS NOT NULL`,
          );
          await tx.$executeRawUnsafe(
            `UPDATE "pagos" SET "medio" = 'transferencia' WHERE "medio" = 'efectivo' AND NOT "confirmado"`,
          );
          await operacion(tx);
          throw new Revertir();
        },
        { maxWait: 10000, timeout: 30000 },
      ),
    ).rejects.toBeInstanceOf(Revertir);
  }

  async function crearFactura(tx: Transaccion, datos: DatosFactura = {}) {
    const total = datos.total ?? 100000;
    const pedido = await tx.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(tx),
        clienteId: idCliente,
        creadoPorId: idEncargada,
        estado: 'entregado',
        distribuidorId: idDistribuidor,
        total,
        fechaEntrega: new Date(),
      },
    });
    const maximo = await tx.factura.aggregate({ _max: { numero: true } });
    return tx.factura.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: (maximo._max.numero ?? 0) + 1,
        pedidoId: pedido.id,
        formaPago: 'contado',
        total,
        saldo: datos.saldo ?? total,
        estado: datos.estado ?? 'pendiente',
      },
    });
  }

  function crearPago(tx: Transaccion, facturaId: number, datos: DatosPago) {
    const confirmadoPorId = datos.confirmadoPorId ?? null;
    return tx.pago.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        facturaId,
        monto: datos.monto,
        medio: datos.medio ?? 'efectivo',
        recibidoPorId: datos.recibidoPorId ?? idDistribuidor,
        confirmado: confirmadoPorId !== null,
        confirmadoPorId,
        cuadreId: datos.cuadreId ?? null,
      },
    });
  }

  function crearCuadre(tx: Transaccion, monto: number) {
    return tx.cuadreEfectivo.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        distribuidorId: idDistribuidor,
        recibidoPorId: idDueno,
        montoEsperado: monto,
        montoEntregado: monto,
        diferencia: 0,
      },
    });
  }

  async function crearCredito(tx: Transaccion, pedidoId: number, monto: number) {
    const detalle = await tx.pedidoDetalle.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoId,
        varianteId: idVariante,
        cantidad: 2,
        precioUnitario: monto,
        costoUnitario: 0,
      },
    });
    await tx.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: detalle.id,
        cantidad: 1,
        motivo: 'Llegó dañado',
        estado: 'aprobada',
        montoCredito: monto,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
    await tx.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: detalle.id,
        cantidad: 1,
        motivo: 'Rechazada no descuenta',
        estado: 'rechazada',
        montoCredito: 0,
        resueltoPorId: idEncargada,
        fechaResolucion: new Date(),
      },
    });
  }

  function leerFacturas(tx: Transaccion, ids: number[]) {
    return tx.factura.findMany({
      where: { id: { in: ids } },
      select: { id: true, saldo: true, estado: true },
      orderBy: { id: 'asc' },
    });
  }

  function leerPagos(tx: Transaccion, facturaIds: number[]) {
    return tx.pago.findMany({ where: { facturaId: { in: facturaIds } }, orderBy: { id: 'asc' } });
  }

  async function fallaSinCambios(tx: Transaccion, patron: RegExp) {
    const valida = await crearFactura(tx);
    const pendiente = await crearPago(tx, valida.id, { monto: 1000 });
    await tx.$executeRawUnsafe('SAVEPOINT antes_de_migrar');
    let error: unknown = null;
    try {
      await migrar(tx);
    } catch (capturado) {
      error = capturado;
    }
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes_de_migrar');
    expect(String((error as Error | null)?.message)).toMatch(patron);
    expect(await tx.pago.findUniqueOrThrow({ where: { id: pendiente.id } })).toEqual(pendiente);
    expect((await tx.factura.findUniqueOrThrow({ where: { id: valida.id } })).saldo).toEqual(
      valida.saldo,
    );
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    idDueno = (
      await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial(process.env.SEMILLA_DUENO_TELEFONO as string),
      })
    ).id;
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idVariante = (await prisma.variante.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });

  afterAll(async function () {
    await app.close();
  });

  it('confirma el efectivo pendiente de facturas vigentes a nombre de quien lo recibió y descuenta cada saldo una sola vez', async function () {
    await enTransaccionRevertida(async function (tx) {
      const parcial = await crearFactura(tx, { total: 100000, saldo: 60000 });
      const confirmada = await crearPago(tx, parcial.id, {
        monto: 20000,
        medio: 'transferencia',
        confirmadoPorId: idEncargada,
      });
      const cuadre = await crearCuadre(tx, 10000);
      const cuadrado = await crearPago(tx, parcial.id, {
        monto: 10000,
        confirmadoPorId: idDueno,
        cuadreId: cuadre.id,
      });
      await crearCredito(tx, parcial.pedidoId, 10000);
      const delRepartidor = await crearPago(tx, parcial.id, { monto: '15000.25' });
      const deLaEncargada = await crearPago(tx, parcial.id, {
        monto: '4999.75',
        recibidoPorId: idEncargada,
      });
      const transferencia = await crearPago(tx, parcial.id, {
        monto: 30000,
        medio: 'transferencia',
      });
      const completa = await crearFactura(tx, { total: '50000.50' });
      const unico = await crearPago(tx, completa.id, { monto: '50000.50' });
      const sinEfectivo = await crearFactura(tx, { total: 70000 });
      const ids = [parcial.id, completa.id, sinEfectivo.id];
      const antes = await leerPagos(tx, ids);
      const cuadresAntes = await tx.cuadreEfectivo.findMany({ orderBy: { id: 'asc' } });

      await migrar(tx);

      const despues = await leerPagos(tx, ids);
      const porId = new Map(
        despues.map(function (pago) {
          return [pago.id, pago];
        }),
      );
      for (const [pago, receptor] of [
        [delRepartidor, idDistribuidor],
        [deLaEncargada, idEncargada],
        [unico, idDistribuidor],
      ] as const) {
        expect(porId.get(pago.id)).toMatchObject({
          medio: 'efectivo',
          monto: pago.monto,
          recibidoPorId: receptor,
          confirmado: true,
          confirmadoPorId: receptor,
          cuadreId: null,
          fecha: pago.fecha,
          claveIdempotencia: pago.claveIdempotencia,
        });
      }
      for (const pago of [confirmada, cuadrado, transferencia]) {
        expect(porId.get(pago.id)).toEqual(
          antes.find(function (fila) {
            return fila.id === pago.id;
          }),
        );
      }
      expect(await leerFacturas(tx, ids)).toEqual([
        { id: parcial.id, saldo: parcial.saldo.minus(20000), estado: 'pendiente' },
        { id: completa.id, saldo: completa.saldo.minus(completa.saldo), estado: 'pagada' },
        { id: sinEfectivo.id, saldo: sinEfectivo.saldo, estado: 'pendiente' },
      ]);
      expect(await tx.cuadreEfectivo.findMany({ orderBy: { id: 'asc' } })).toEqual(cuadresAntes);

      const facturasMigradas = await leerFacturas(tx, ids);
      await migrar(tx);

      expect(await leerFacturas(tx, ids)).toEqual(facturasMigradas);
      expect(await leerPagos(tx, ids)).toEqual(despues);
    });
  });

  it('no convierte el efectivo de facturas anuladas ni cambia su saldo', async function () {
    await enTransaccionRevertida(async function (tx) {
      const anulada = await crearFactura(tx, { estado: 'anulada' });
      const pendiente = await crearPago(tx, anulada.id, { monto: 25000 });
      const vigente = await crearFactura(tx);
      await crearPago(tx, vigente.id, { monto: 5000 });

      await migrar(tx);

      expect(await tx.pago.findUniqueOrThrow({ where: { id: pendiente.id } })).toEqual(pendiente);
      expect(await tx.factura.findUniqueOrThrow({ where: { id: anulada.id } })).toEqual(anulada);
      expect((await tx.factura.findUniqueOrThrow({ where: { id: vigente.id } })).saldo).toEqual(
        vigente.saldo.minus(5000),
      );
    });
  });

  it('se detiene sin cambios si un saldo no coincide con total - confirmados - créditos', async function () {
    await enTransaccionRevertida(async function (tx) {
      const incoherente = await crearFactura(tx, { total: 100000, saldo: 90000 });
      await crearPago(tx, incoherente.id, { monto: 1000 });

      await fallaSinCambios(
        tx,
        new RegExp(`el saldo no es total - pagos confirmados - créditos .*#${incoherente.numero}`),
      );
    });
  });

  it('se detiene sin cambios si el efectivo pendiente supera el saldo', async function () {
    await enTransaccionRevertida(async function (tx) {
      const excedida = await crearFactura(tx, { total: 100000, saldo: 10000 });
      await crearPago(tx, excedida.id, {
        monto: 90000,
        medio: 'transferencia',
        confirmadoPorId: idEncargada,
      });
      await crearPago(tx, excedida.id, { monto: '10000.01' });

      await fallaSinCambios(
        tx,
        new RegExp(`el efectivo pendiente supera el saldo .*#${excedida.numero}`),
      );
    });
  });

  it('se detiene sin cambios si un pago sin confirmar ya está asociado a un cuadre', async function () {
    await enTransaccionRevertida(async function (tx) {
      const factura = await crearFactura(tx);
      const cuadre = await crearCuadre(tx, 3000);
      await crearPago(tx, factura.id, { monto: 3000, cuadreId: cuadre.id });

      await fallaSinCambios(
        tx,
        new RegExp(`pagos sin confirmar asociados a un cuadre .*#${factura.numero}`),
      );
    });
  });
});
