import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { EstadoFactura, PeriodicidadCuotas } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { inicioDelDia } from './../src/comun/fechas/zona-horaria';
import { Prisma } from './../src/generated/prisma/client';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import { calcularCuotas } from './../src/ventas/facturas/cuotas';
import { numeroPedidoNuevo } from './numeracion-prueba';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const INICIO = '-- inicio carga de cuotas';
const FIN = '-- fin carga de cuotas';

function sqlCargaDeCuotas(): string {
  const contenido = readFileSync(
    join(__dirname, '..', 'prisma', 'migrations', '20261127120000_cuotas_factura', 'migration.sql'),
    'utf8',
  );
  const inicio = contenido.indexOf(INICIO);
  const fin = contenido.indexOf(FIN);
  if (inicio < 0 || fin < inicio) {
    throw new Error('No se encontró el bloque de carga de cuotas en la migración');
  }
  return contenido
    .slice(inicio + INICIO.length, fin)
    .trim()
    .replace(/;$/, '');
}

class Revertir extends Error {}

interface DatosPlan {
  periodicidad: PeriodicidadCuotas;
  numeroCuotas: number;
  fechaInicio: string;
}

describe('Migración de cuotas de facturas existentes (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let idEncargada: number;
  let idDistribuidor: number;
  let idCliente: number;

  async function enTransaccionRevertida(operacion: (tx: Transaccion) => Promise<void>) {
    await expect(
      prisma.$transaction(
        async function (tx) {
          await operacion(tx);
          throw new Revertir();
        },
        { maxWait: 10000, timeout: 30000 },
      ),
    ).rejects.toBeInstanceOf(Revertir);
  }

  async function crearFactura(
    tx: Transaccion,
    total: string,
    plan: DatosPlan | null,
    estado: EstadoFactura = 'pendiente',
  ) {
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
        formaPago: plan === null ? 'contado' : 'financiado',
        fechaVencimiento: plan === null ? null : new Date('2040-01-01T00:00:00.000Z'),
        periodicidadCuotas: plan?.periodicidad ?? null,
        numeroCuotas: plan?.numeroCuotas ?? null,
        fechaInicioCuotas: plan === null ? null : inicioDelDia(plan.fechaInicio),
        total,
        saldo: total,
        estado,
      },
    });
  }

  function esperadas(plan: DatosPlan, total: string) {
    return calcularCuotas(plan, new Prisma.Decimal(total)).map(function (cuota) {
      return {
        numero: cuota.numero,
        fecha: inicioDelDia(cuota.fecha).toISOString(),
        vencimiento: cuota.vencimiento.toISOString(),
        monto: cuota.monto.toString(),
      };
    });
  }

  async function guardadas(tx: Transaccion, facturaId: number) {
    return (
      await tx.facturaCuota.findMany({ where: { facturaId }, orderBy: { numero: 'asc' } })
    ).map(function (cuota) {
      return {
        numero: cuota.numero,
        fecha: cuota.fecha.toISOString(),
        vencimiento: cuota.vencimiento.toISOString(),
        monto: cuota.monto.toString(),
      };
    });
  }

  async function cargar(tx: Transaccion) {
    await tx.$executeRawUnsafe(
      'ALTER TABLE "factura_cuotas" ALTER COLUMN "empresa_id" SET DEFAULT 1',
    );
    return tx.$executeRawUnsafe(sqlCargaDeCuotas());
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idCliente = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
  });

  afterAll(async function () {
    await app.close();
  });

  it.each([
    [
      'mensual que empieza el 31 y cruza febrero y un año bisiesto',
      { periodicidad: 'mensual', numeroCuotas: 14, fechaInicio: '2027-12-31' },
      '100000.05',
    ],
    [
      'mensual que empieza el 30 de enero',
      { periodicidad: 'mensual', numeroCuotas: 3, fechaInicio: '2029-01-30' },
      '9900',
    ],
    [
      'quincenal con residuo en la última cuota',
      { periodicidad: 'quincenal', numeroCuotas: 7, fechaInicio: '2030-12-20' },
      '100000.01',
    ],
    [
      'de una sola cuota',
      { periodicidad: 'quincenal', numeroCuotas: 1, fechaInicio: '2030-06-15' },
      '45000.5',
    ],
    [
      'de 120 cuotas',
      { periodicidad: 'mensual', numeroCuotas: 120, fechaInicio: '2030-01-31' },
      '1234.56',
    ],
    ['con total 0', { periodicidad: 'mensual', numeroCuotas: 2, fechaInicio: '2030-03-01' }, '0'],
  ] as const)(
    'un plan %s genera las mismas cuotas que el cálculo actual',
    async function (_caso, plan, total) {
      await enTransaccionRevertida(async function (tx) {
        const factura = await crearFactura(tx, total, plan);

        await cargar(tx);

        expect(await guardadas(tx, factura.id)).toEqual(esperadas(plan, total));
      });
    },
  );

  it('crea cuotas también para facturas anuladas o pagadas, sin cambiar saldos, estados ni pagos', async function () {
    await enTransaccionRevertida(async function (tx) {
      const plan = { periodicidad: 'mensual', numeroCuotas: 2, fechaInicio: '2030-05-10' } as const;
      const anulada = await crearFactura(tx, '20000', plan, 'anulada');
      const pagada = await tx.factura.update({
        where: { id: (await crearFactura(tx, '30000', plan)).id },
        data: { saldo: 0, estado: 'pagada' },
      });
      const pago = await tx.pago.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          facturaId: pagada.id,
          monto: 30000,
          medio: 'efectivo',
          recibidoPorId: idDistribuidor,
          confirmado: true,
          confirmadoPorId: idDistribuidor,
        },
      });
      const sinPlan = await crearFactura(tx, '15000', null);
      const facturasAntes = await tx.factura.findMany({
        where: { id: { in: [anulada.id, pagada.id, sinPlan.id] } },
        orderBy: { id: 'asc' },
      });

      await cargar(tx);

      expect(await guardadas(tx, anulada.id)).toEqual(esperadas(plan, '20000'));
      expect(await guardadas(tx, pagada.id)).toEqual(esperadas(plan, '30000'));
      expect(await guardadas(tx, sinPlan.id)).toEqual([]);
      expect(
        await tx.factura.findMany({
          where: { id: { in: [anulada.id, pagada.id, sinPlan.id] } },
          orderBy: { id: 'asc' },
        }),
      ).toEqual(facturasAntes);
      const pagoDespues = await tx.pago.findUniqueOrThrow({ where: { id: pago.id } });
      expect(pagoDespues).toEqual(pago);
      expect(pagoDespues.motivo).toBeNull();
    });
  });

  it('volver a ejecutar la carga no duplica ni cambia cuotas existentes', async function () {
    await enTransaccionRevertida(async function (tx) {
      const plan = {
        periodicidad: 'quincenal',
        numeroCuotas: 3,
        fechaInicio: '2030-08-01',
      } as const;
      const factura = await crearFactura(tx, '10000', plan);
      await cargar(tx);
      const primera = await tx.facturaCuota.findMany({
        where: { facturaId: factura.id },
        orderBy: { numero: 'asc' },
      });

      expect(await cargar(tx)).toBe(0);

      expect(
        await tx.facturaCuota.findMany({
          where: { facturaId: factura.id },
          orderBy: { numero: 'asc' },
        }),
      ).toEqual(primera);
    });
  });

  it('la base rechaza una cuota repetida para la misma factura y un motivo en blanco', async function () {
    await enTransaccionRevertida(async function (tx) {
      const plan = { periodicidad: 'mensual', numeroCuotas: 1, fechaInicio: '2030-02-01' } as const;
      const factura = await crearFactura(tx, '5000', plan);
      await cargar(tx);
      await tx.$executeRawUnsafe('SAVEPOINT antes_de_repetir');

      await expect(
        tx.facturaCuota.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            facturaId: factura.id,
            numero: 1,
            fecha: new Date('2030-02-01T05:00:00.000Z'),
            vencimiento: new Date('2030-02-02T04:59:59.999Z'),
            monto: 1,
          },
        }),
      ).rejects.toThrow();
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes_de_repetir');

      await expect(
        tx.pago.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            facturaId: factura.id,
            monto: 1,
            medio: 'efectivo',
            recibidoPorId: idDistribuidor,
            motivo: '   ',
          },
        }),
      ).rejects.toThrow();
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes_de_repetir');
    });
  });
});
