import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../generated/prisma/client';
import { ReservasService } from '../../inventario/reservas/reservas.service';
import { VentasRepository } from '../ventas.repository';
import {
  AnulacionFacturasService,
  MENSAJE_FACTURA_NO_ANULABLE,
  MENSAJE_FACTURA_PEDIDO_AVANZADO,
  mensajeFacturaConPagos,
} from './anulacion.service';
import { FacturasRepository } from './facturas.repository';
import { MENSAJE_FACTURA_INEXISTENTE } from './facturas.service';
import { AvisosPedidosService } from '../avisos/avisos-pedidos.service';

const TX = { soy: 'transaccion' };
const FECHA = new Date('2026-11-01T15:00:00.000Z');
const DETALLES = [
  { varianteId: 10, cantidad: 2 },
  { varianteId: 11, cantidad: 1 },
];

function facturaParaAnular(estado: 'pendiente' | 'pagada' | 'anulada' = 'pendiente') {
  return { id: 5, estado, pedido: { id: 30, numero: 3 } };
}

function detalle(estado: 'pendiente' | 'anulada') {
  return {
    numero: 8,
    fecha: FECHA,
    formaPago: 'contado',
    fechaVencimiento: null,
    periodicidadCuotas: null,
    numeroCuotas: null,
    fechaInicioCuotas: null,
    total: new Prisma.Decimal('9900'),
    saldo: new Prisma.Decimal('9900'),
    estado,
    pagos: [],
    pedido: {
      numero: 3,
      estado: estado === 'anulada' ? 'cancelado' : 'facturado',
      cliente: { id: 2, nombre: 'Tienda' },
      detalles: [],
    },
  };
}

describe('AnulacionFacturasService', function () {
  const avisos = { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() };
  let servicio: AnulacionFacturasService;
  const orden: string[] = [];
  const repositorio = {
    buscarParaAnular: jest.fn(),
    marcarAnulada: jest.fn(),
    buscarDetalle: jest.fn(),
    bloquearFactura: jest.fn(),
    abrirExcepciones: jest.fn(),
    contarExcepcionesAbiertas: jest.fn(),
    contarPagos: jest.fn(),
  };
  const pedidos = {
    enTransaccion: jest.fn(),
    bloquearPedido: jest.fn(),
    buscarPedidoGestion: jest.fn(),
    cancelarPedido: jest.fn(),
  };
  const reservas = { liberar: jest.fn() };

  function bloqueado(estado: string) {
    pedidos.bloquearPedido.mockImplementation(function () {
      orden.push('bloquear');
      return Promise.resolve({ id: 30, estado, clienteId: 2, creadoPorId: 4 });
    });
  }

  function sinEscrituras() {
    expect(avisos.pedidoCambiado).not.toHaveBeenCalled();
    expect(reservas.liberar).not.toHaveBeenCalled();
    expect(pedidos.cancelarPedido).not.toHaveBeenCalled();
    expect(repositorio.marcarAnulada).not.toHaveBeenCalled();
    expect(repositorio.abrirExcepciones).not.toHaveBeenCalled();
  }

  beforeEach(async function () {
    orden.length = 0;
    for (const grupo of [repositorio, pedidos, reservas, avisos]) {
      Object.values(grupo).forEach(function (simulado) {
        simulado.mockReset();
      });
    }
    pedidos.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.buscarParaAnular.mockResolvedValue(facturaParaAnular());
    repositorio.buscarDetalle.mockResolvedValue(detalle('anulada'));
    pedidos.buscarPedidoGestion.mockResolvedValue({ id: 30, detalles: DETALLES });
    reservas.liberar.mockImplementation(function () {
      orden.push('liberar');
      return Promise.resolve();
    });
    pedidos.cancelarPedido.mockImplementation(function () {
      orden.push('cancelar');
      return Promise.resolve({});
    });
    repositorio.marcarAnulada.mockImplementation(function () {
      orden.push('anular');
      return Promise.resolve();
    });
    repositorio.bloquearFactura.mockImplementation(function () {
      orden.push('bloquear factura');
      return Promise.resolve();
    });
    repositorio.abrirExcepciones.mockImplementation(function () {
      orden.push('abrir excepciones');
      return Promise.resolve();
    });
    repositorio.contarExcepcionesAbiertas.mockResolvedValue(0);
    repositorio.contarPagos.mockImplementation(function () {
      orden.push('contar pagos');
      return Promise.resolve(0);
    });
    const modulo = await Test.createTestingModule({
      providers: [
        AnulacionFacturasService,
        { provide: AvisosPedidosService, useValue: avisos },
        { provide: FacturasRepository, useValue: repositorio },
        { provide: VentasRepository, useValue: pedidos },
        { provide: ReservasService, useValue: reservas },
      ],
    }).compile();
    servicio = modulo.get(AnulacionFacturasService);
  });

  it('bloquea el pedido, libera las reservas, cancela el pedido y anula la factura', async function () {
    bloqueado('facturado');

    const resultado = await servicio.anularFactura(8, { motivo: 'Cliente desistió' }, 2);

    expect(orden).toEqual([
      'bloquear',
      'bloquear factura',
      'contar pagos',
      'liberar',
      'cancelar',
      'anular',
      'abrir excepciones',
    ]);
    expect(repositorio.bloquearFactura).toHaveBeenCalledWith(TX, 5);
    expect(repositorio.contarPagos).toHaveBeenCalledWith(TX, 5);
    expect(repositorio.abrirExcepciones).toHaveBeenCalledWith(TX, 5, 2, expect.any(Date));
    expect(pedidos.bloquearPedido).toHaveBeenCalledWith(TX, 3);
    expect(reservas.liberar).toHaveBeenCalledWith(TX, DETALLES);
    expect(pedidos.cancelarPedido).toHaveBeenCalledWith(TX, 30, {
      motivo: 'Cliente desistió',
      canceladoPorId: 2,
      fecha: expect.any(Date) as Date,
    });
    expect(repositorio.marcarAnulada).toHaveBeenCalledWith(TX, 5);
    expect(repositorio.buscarDetalle).toHaveBeenCalledWith(8, TX);
    expect(resultado).toMatchObject({ estado: 'anulada', pedido: { estado: 'cancelado' } });
    expect(avisos.pedidoCambiado).toHaveBeenCalledTimes(1);
    expect(avisos.pedidoCambiado).toHaveBeenCalledWith({ creadoPorId: 4 });
    expect(pedidos.enTransaccion.mock.invocationCallOrder[0]).toBeLessThan(
      avisos.pedidoCambiado.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['pendiente', 1, 'No se puede anular la factura #8 porque tiene 1 pago registrado.'],
    ['pagada', 3, 'No se puede anular la factura #8 porque tiene 3 pagos registrados.'],
  ] as const)(
    'una factura %s con %i pagos responde 409 sin escribir ni abrir excepciones',
    async function (estado, pagos, inicio) {
      bloqueado('facturado');
      repositorio.buscarParaAnular.mockResolvedValue(facturaParaAnular(estado));
      repositorio.contarPagos.mockResolvedValue(pagos);

      await expect(servicio.anularFactura(8, { motivo: 'Error al facturar' }, 2)).rejects.toThrow(
        new ConflictException(mensajeFacturaConPagos(8, pagos)),
      );
      expect(mensajeFacturaConPagos(8, pagos)).toBe(
        `${inicio} La anulación de facturas con pagos aún no está disponible.`,
      );
      expect(repositorio.contarPagos).toHaveBeenCalledWith(TX, 5);
      expect(pedidos.buscarPedidoGestion).not.toHaveBeenCalled();
      sinEscrituras();
    },
  );

  it('usa el estado leído después del bloqueo', async function () {
    bloqueado('facturado');
    repositorio.buscarParaAnular
      .mockResolvedValueOnce(facturaParaAnular('pendiente'))
      .mockResolvedValueOnce(facturaParaAnular('anulada'));

    await servicio.anularFactura(8, { motivo: 'Otro motivo' }, 9);

    sinEscrituras();
  });

  it('un reintento sobre una factura anulada devuelve su estado sin escribir', async function () {
    bloqueado('cancelado');
    repositorio.buscarParaAnular.mockResolvedValue(facturaParaAnular('anulada'));

    await expect(servicio.anularFactura(8, { motivo: 'Otro motivo' }, 9)).resolves.toMatchObject({
      estado: 'anulada',
    });
    expect(repositorio.contarPagos).not.toHaveBeenCalled();
    sinEscrituras();
  });

  it.each(['empacado', 'en_reparto', 'entregado'])(
    'rechaza con 409 un pedido %s',
    async function (estado) {
      bloqueado(estado);

      await expect(servicio.anularFactura(8, { motivo: 'Motivo' }, 2)).rejects.toThrow(
        new ConflictException(MENSAJE_FACTURA_PEDIDO_AVANZADO),
      );
      sinEscrituras();
    },
  );

  it.each(['pendiente', 'cancelado'])(
    'rechaza con 409 una factura vigente de un pedido %s',
    async function (estado) {
      bloqueado(estado);

      await expect(servicio.anularFactura(8, { motivo: 'Motivo' }, 2)).rejects.toThrow(
        new ConflictException(MENSAJE_FACTURA_NO_ANULABLE),
      );
      sinEscrituras();
    },
  );

  it('responde 404 si la factura no existe, sin bloquear', async function () {
    repositorio.buscarParaAnular.mockResolvedValue(null);

    await expect(servicio.anularFactura(99, { motivo: 'Motivo' }, 2)).rejects.toThrow(
      new NotFoundException(MENSAJE_FACTURA_INEXISTENTE),
    );
    expect(pedidos.bloquearPedido).not.toHaveBeenCalled();
    sinEscrituras();
  });
});
