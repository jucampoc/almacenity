import { ConflictException } from '@nestjs/common';
import type { SolicitudRegistrarPago } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import type { FinanzasRepository } from './finanzas.repository';
import { FinanzasService, normalizarNotaPago } from './finanzas.service';

const CLAVE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const USUARIO = 7;

const FACTURA_POR_COBRAR = {
  numero: 31,
  fecha: new Date('2026-11-10T15:00:00.000Z'),
  fechaVencimiento: null,
  total: new Prisma.Decimal(100000),
  saldo: new Prisma.Decimal(100000),
  pedido: { numero: 57, cliente: { id: 4, nombre: 'Tienda' } },
  pagos: [],
};

function crearRepositorio(notaExistente: string | null | undefined) {
  const tx = {};
  const existente =
    notaExistente === undefined
      ? null
      : {
          id: 90,
          monto: new Prisma.Decimal(1000),
          medio: 'efectivo' as const,
          confirmado: false,
          fecha: new Date('2026-11-18T16:00:00.000Z'),
          facturaId: 3,
          recibidoPorId: USUARIO,
          nota: notaExistente,
          motivo: null,
          factura: { numero: 31 },
        };
  const repositorio = {
    enTransaccion: jest.fn(function (operacion: (tx: object) => Promise<unknown>) {
      return operacion(tx);
    }),
    bloquearClave: jest.fn().mockResolvedValue(undefined),
    buscarPagoPorClave: jest.fn().mockResolvedValue(existente),
    bloquearFacturaConSaldo: jest
      .fn()
      .mockResolvedValue({ id: 3, estado: 'pendiente', saldo: new Prisma.Decimal(100000) }),
    buscarEstadoCuotas: jest.fn().mockResolvedValue({
      periodicidadCuotas: null,
      numeroCuotas: null,
      fechaInicioCuotas: null,
      cuotas: [],
      pagos: [],
      pedido: { detalles: [] },
    }),
    sumarPagosPendientes: jest.fn().mockResolvedValue(new Prisma.Decimal(0)),
    crearPago: jest.fn().mockResolvedValue({
      id: 91,
      monto: new Prisma.Decimal(1000),
      medio: 'efectivo',
      confirmado: true,
      fecha: new Date('2026-11-18T16:00:00.000Z'),
    }),
    actualizarSaldo: jest.fn().mockResolvedValue(undefined),
    buscarFacturaPorCobrar: jest.fn().mockResolvedValue(FACTURA_POR_COBRAR),
  };
  return {
    repositorio,
    servicio: new FinanzasService(repositorio as unknown as FinanzasRepository),
  };
}

function solicitud(nota?: string | null): SolicitudRegistrarPago {
  return { monto: 1000, medio: 'efectivo', claveIdempotencia: CLAVE, nota };
}

describe('normalizarNotaPago', function () {
  it.each([
    [undefined, null],
    [null, null],
    ['', null],
    ['  \n\t ', null],
    ['  Pagó en la tienda  ', 'Pagó en la tienda'],
  ])('%p se guarda como %p', function (nota, esperada) {
    expect(normalizarNotaPago(nota)).toBe(esperada);
  });
});

describe('FinanzasService.registrarPago: nota', function () {
  it.each([
    [undefined, null],
    ['   ', null],
    ['  Cliente pagó con billetes de 50  ', 'Cliente pagó con billetes de 50'],
  ])(
    'con la nota %p crea el pago con la nota %p y sin cambiar sus demás datos',
    async function (nota, esperada) {
      const { repositorio, servicio } = crearRepositorio(undefined);

      const resultado = await servicio.registrarPago(31, solicitud(nota), USUARIO, true);

      expect(resultado.creado).toBe(true);
      expect(repositorio.crearPago).toHaveBeenCalledTimes(1);
      expect(repositorio.crearPago).toHaveBeenCalledWith(
        {},
        {
          facturaId: 3,
          monto: new Prisma.Decimal(1000),
          medio: 'efectivo',
          recibidoPorId: USUARIO,
          claveIdempotencia: CLAVE,
          nota: esperada,
          motivo: null,
        },
        USUARIO,
      );
    },
  );

  it.each([
    ['la misma nota', 'Pagó en la tienda', 'Pagó en la tienda'],
    ['la misma nota con espacios', 'Pagó en la tienda', '  Pagó en la tienda '],
    ['sin nota omitida', null, undefined],
    ['sin nota con solo espacios', null, '   '],
  ])('un reintento con %s es idempotente', async function (_caso, notaGuardada, notaReintento) {
    const { repositorio, servicio } = crearRepositorio(notaGuardada);

    const resultado = await servicio.registrarPago(31, solicitud(notaReintento), USUARIO, true);

    expect(resultado.creado).toBe(false);
    expect(resultado.respuesta.pago.id).toBe(90);
    expect(repositorio.crearPago).not.toHaveBeenCalled();
  });

  it.each([
    ['otra nota', 'Pagó en la tienda', 'Pagó en la casa'],
    ['nota sobre un pago sin nota', null, 'Pagó en la tienda'],
    ['sin nota sobre un pago con nota', 'Pagó en la tienda', undefined],
    ['solo espacios sobre un pago con nota', 'Pagó en la tienda', '   '],
  ])(
    'la misma clave con %s responde conflicto',
    async function (_caso, notaGuardada, notaReintento) {
      const { repositorio, servicio } = crearRepositorio(notaGuardada);

      await expect(
        servicio.registrarPago(31, solicitud(notaReintento), USUARIO, true),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repositorio.crearPago).not.toHaveBeenCalled();
    },
  );
});
