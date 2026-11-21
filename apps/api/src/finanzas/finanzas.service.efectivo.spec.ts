import { ConflictException, GoneException } from '@nestjs/common';
import type { MedioPago } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import type { FinanzasRepository } from './finanzas.repository';
import { FinanzasService, MENSAJE_CUADRES_RETIRADOS } from './finanzas.service';

const CLAVE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const USUARIO = 7;

function crearRepositorio(saldo: number, pendientes = 0, existente: object | null = null) {
  const tx = {};
  const repositorio = {
    enTransaccion: jest.fn(function (operacion: (tx: object) => Promise<unknown>) {
      return operacion(tx);
    }),
    bloquearClave: jest.fn().mockResolvedValue(undefined),
    buscarPagoPorClave: jest.fn().mockResolvedValue(existente),
    bloquearFacturaConSaldo: jest
      .fn()
      .mockResolvedValue({ id: 3, estado: 'pendiente', saldo: new Prisma.Decimal(saldo) }),
    bloquearFacturaCobrable: jest
      .fn()
      .mockResolvedValue({ id: 3, estado: 'pendiente', saldo: new Prisma.Decimal(saldo) }),
    buscarEstadoCuotas: jest.fn().mockResolvedValue({
      periodicidadCuotas: null,
      numeroCuotas: null,
      fechaInicioCuotas: null,
      cuotas: [],
      pagos: [],
      pedido: { detalles: [] },
    }),
    sumarPagosPendientes: jest.fn().mockResolvedValue(new Prisma.Decimal(pendientes)),
    crearPago: jest.fn(function (_tx: object, datos: { monto: Prisma.Decimal; medio: MedioPago }) {
      return Promise.resolve({
        id: 91,
        monto: datos.monto,
        medio: datos.medio,
        confirmado: datos.medio === 'efectivo',
        fecha: new Date('2026-11-18T16:00:00.000Z'),
      });
    }),
    actualizarSaldo: jest.fn().mockResolvedValue(undefined),
    buscarFacturaPorCobrar: jest.fn().mockResolvedValue({
      numero: 31,
      fecha: new Date('2026-11-10T15:00:00.000Z'),
      fechaVencimiento: null,
      total: new Prisma.Decimal(100000),
      saldo: new Prisma.Decimal(saldo),
      pedido: { numero: 57, cliente: { id: 4, nombre: 'Tienda' } },
      pagos: [],
    }),
  };
  return {
    tx,
    repositorio,
    servicio: new FinanzasService(repositorio as unknown as FinanzasRepository),
  };
}

function solicitud(medio: MedioPago, monto: number) {
  return { monto, medio, claveIdempotencia: CLAVE };
}

describe('FinanzasService.registrarPago: efectivo sin cuadre', function () {
  it.each([
    ['el repartidor', false],
    ['quien cobra cualquier factura', true],
  ])(
    'el efectivo de %s queda confirmado por quien lo recibe y descuenta el saldo una vez',
    async function (_caso, cualquierFactura) {
      const { tx, repositorio, servicio } = crearRepositorio(100000, 20000);

      const resultado = await servicio.registrarPago(
        31,
        solicitud('efectivo', 30000),
        USUARIO,
        cualquierFactura,
      );

      expect(resultado.creado).toBe(true);
      expect(resultado.respuesta.pago.confirmado).toBe(true);
      expect(repositorio.crearPago).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ medio: 'efectivo', recibidoPorId: USUARIO }),
        USUARIO,
      );
      expect(repositorio.actualizarSaldo).toHaveBeenCalledTimes(1);
      expect(repositorio.actualizarSaldo).toHaveBeenCalledWith(
        tx,
        3,
        new Prisma.Decimal(70000),
        'pendiente',
      );
    },
  );

  it('el efectivo que cubre todo el saldo deja la factura pagada', async function () {
    const { tx, repositorio, servicio } = crearRepositorio(45000.5);

    await servicio.registrarPago(31, solicitud('efectivo', 45000.5), USUARIO, true);

    expect(repositorio.actualizarSaldo).toHaveBeenCalledWith(
      tx,
      3,
      new Prisma.Decimal(0),
      'pagada',
    );
  });

  it('la transferencia queda pendiente, sin confirmador y sin tocar el saldo', async function () {
    const { tx, repositorio, servicio } = crearRepositorio(100000);

    const resultado = await servicio.registrarPago(
      31,
      solicitud('transferencia', 30000),
      USUARIO,
      true,
    );

    expect(resultado.respuesta.pago.confirmado).toBe(false);
    expect(repositorio.crearPago).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ medio: 'transferencia' }),
      null,
    );
    expect(repositorio.actualizarSaldo).not.toHaveBeenCalled();
  });

  it('el efectivo que supera el saldo menos las transferencias pendientes se rechaza sin crear nada', async function () {
    const { repositorio, servicio } = crearRepositorio(50000, 30000);

    await expect(
      servicio.registrarPago(31, solicitud('efectivo', 20000.01), USUARIO, true),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repositorio.crearPago).not.toHaveBeenCalled();
    expect(repositorio.actualizarSaldo).not.toHaveBeenCalled();
  });

  it('un reintento idéntico no vuelve a descontar el saldo', async function () {
    const { repositorio, servicio } = crearRepositorio(70000, 0, {
      id: 90,
      monto: new Prisma.Decimal(30000),
      medio: 'efectivo',
      confirmado: true,
      fecha: new Date('2026-11-18T16:00:00.000Z'),
      facturaId: 3,
      recibidoPorId: USUARIO,
      nota: null,
      motivo: null,
      factura: { numero: 31 },
    });

    const resultado = await servicio.registrarPago(31, solicitud('efectivo', 30000), USUARIO, true);

    expect(resultado.creado).toBe(false);
    expect(repositorio.crearPago).not.toHaveBeenCalled();
    expect(repositorio.actualizarSaldo).not.toHaveBeenCalled();
  });
});

describe('FinanzasService.rechazarCuadre', function () {
  it('responde que ya no se registran cuadres', async function () {
    const { servicio } = crearRepositorio(100000);

    await expect(servicio.rechazarCuadre()).rejects.toEqual(
      new GoneException(MENSAJE_CUADRES_RETIRADOS),
    );
  });
});
