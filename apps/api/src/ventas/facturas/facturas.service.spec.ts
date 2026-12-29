import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { SolicitudFacturarPedido } from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { inicioDelDia } from '../../comun/fechas/zona-horaria';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { VentasRepository, type PedidoBloqueado, type PedidoGestion } from '../ventas.repository';
import { VersionCambiadaException } from '../ventas.service';
import {
  FacturasRepository,
  type DatosFacturaNueva,
  type FacturaConPedido,
} from './facturas.repository';
import { plazoDeFactura } from './facturas.mapeo';
import {
  calcularVencimiento,
  FacturasService,
  MENSAJE_PEDIDO_CANCELADO_NO_FACTURABLE,
  MENSAJE_PLAN_CON_PLAZO,
  MENSAJE_PLAN_INICIO_ANTERIOR,
  MENSAJE_PLAN_SOLO_FINANCIADO,
  MENSAJE_PLAZO_OBLIGATORIO,
  MENSAJE_PLAZO_PROHIBIDO,
  PedidoFacturadoException,
  validarPlanCuotas,
  validarPlazo,
} from './facturas.service';
import { AvisosPedidosService } from '../avisos/avisos-pedidos.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const VERSION = new Date('2026-10-14T15:00:00.000Z');
const CLIENTE = {
  id: 2,
  nombre: 'Tienda La Esquina',
  telefono: '3000000101',
  direccion: 'Calle 10 # 5-20',
  usuarioId: null,
};

function bloqueado(cambios: Partial<PedidoBloqueado> = {}): PedidoBloqueado {
  return { id: 30, empresaId: 1, estado: 'pendiente', clienteId: 2, creadoPorId: 4, ...cambios };
}

function pedidoGestion(): PedidoGestion {
  return {
    id: 30,
    empresaId: 1,
    numero: 3,
    clienteId: 2,
    distribuidorId: null,
    empacadorId: null,
    creadoPorId: 4,
    estado: 'pendiente',
    total: new Prisma.Decimal('61800'),
    fechaEmpaque: null,
    fechaEntrega: null,
    nota: null,
    claveIdempotencia: 'c',
    origen: 'persona',
    mayorista: false,
    motivoCancelacion: null,
    canceladoPorId: null,
    fechaCancelacion: null,
    creadoEn: VERSION,
    actualizadoEn: VERSION,
    factura: null,
    cliente: CLIENTE,
    creadoPor: { id: 4, nombre: 'Distribuidor' },
    canceladoPor: null,
    detalles: [],
  };
}

function facturaGuardada(datos: Partial<DatosFacturaNueva> = {}): FacturaConPedido {
  const fecha = datos.fecha ?? new Date('2026-10-14T15:00:00.000Z');
  return {
    id: 1,
    empresaId: 1,
    numero: datos.numero ?? 7,
    pedidoId: 30,
    fecha,
    formaPago: datos.formaPago ?? 'financiado',
    fechaVencimiento:
      datos.fechaVencimiento === undefined
        ? new Date('2026-11-14T04:59:59.999Z')
        : datos.fechaVencimiento,
    periodicidadCuotas: datos.periodicidadCuotas ?? null,
    numeroCuotas: datos.numeroCuotas ?? null,
    fechaInicioCuotas: datos.fechaInicioCuotas ?? null,
    total: new Prisma.Decimal('61800'),
    saldo: new Prisma.Decimal('61800'),
    estado: 'pendiente',
    creadoEn: fecha,
    actualizadoEn: fecha,
    pedido: {
      numero: 3,
      estado: 'facturado',
      actualizadoEn: new Date('2026-10-14T15:00:01.000Z'),
      cliente: CLIENTE,
    },
  };
}

describe('validarPlazo', function () {
  it('financiado exige plazo y contado lo prohíbe', function () {
    expect(validarPlazo({ formaPago: 'financiado', plazoDias: 30, versionEsperada: 'v' })).toBe(30);
    expect(validarPlazo({ formaPago: 'contado', versionEsperada: 'v' })).toBeNull();
    expect(function () {
      validarPlazo({ formaPago: 'financiado', versionEsperada: 'v' });
    }).toThrow(new BadRequestException(MENSAJE_PLAZO_OBLIGATORIO));
    expect(function () {
      validarPlazo({ formaPago: 'contado', plazoDias: 15, versionEsperada: 'v' });
    }).toThrow(new BadRequestException(MENSAJE_PLAZO_PROHIBIDO));
  });
});

describe('validarPlanCuotas', function () {
  const PLAN = { periodicidad: 'mensual' as const, numeroCuotas: 3, fechaInicio: '2026-01-31' };

  it('sin plan conserva el flujo de plazo en días', function () {
    expect(
      validarPlanCuotas({ formaPago: 'financiado', plazoDias: 30, versionEsperada: 'v' }),
    ).toBeNull();
    expect(
      validarPlanCuotas({
        formaPago: 'financiado',
        plazoDias: 30,
        planCuotas: null,
        versionEsperada: 'v',
      }),
    ).toBeNull();
  });

  it('una factura financiada con plan no exige plazo en días', function () {
    const solicitud: SolicitudFacturarPedido = {
      formaPago: 'financiado',
      planCuotas: PLAN,
      versionEsperada: 'v',
    };

    expect(validarPlanCuotas(solicitud)).toEqual(PLAN);
    expect(validarPlazo(solicitud)).toBeNull();
  });

  it('rechaza un plan en contado o junto con plazo en días', function () {
    expect(function () {
      validarPlanCuotas({ formaPago: 'contado', planCuotas: PLAN, versionEsperada: 'v' });
    }).toThrow(new BadRequestException(MENSAJE_PLAN_SOLO_FINANCIADO));
    expect(function () {
      validarPlanCuotas({
        formaPago: 'financiado',
        plazoDias: 30,
        planCuotas: PLAN,
        versionEsperada: 'v',
      });
    }).toThrow(new BadRequestException(MENSAJE_PLAN_CON_PLAZO));
  });
});

describe('calcularVencimiento', function () {
  it('es el último instante del día hoy + plazo en Bogotá', function () {
    expect(calcularVencimiento(new Date('2026-10-14T15:00:00.000Z'), 30).toISOString()).toBe(
      '2026-11-14T04:59:59.999Z',
    );
  });

  it('a las 23:30 de Bogotá (ya el día siguiente en UTC) cuenta desde el día de Bogotá', function () {
    const ahora = new Date('2026-10-15T04:30:00.000Z');

    expect(calcularVencimiento(ahora, 1).toISOString()).toBe('2026-10-16T04:59:59.999Z');
    expect(plazoDeFactura(ahora, calcularVencimiento(ahora, 1))).toBe(1);
  });

  it('el plazo guardado se recupera desde la fecha y el vencimiento', function () {
    const fecha = new Date('2026-10-14T23:00:00.000Z');

    expect(plazoDeFactura(fecha, calcularVencimiento(fecha, 15))).toBe(15);
    expect(plazoDeFactura(fecha, null)).toBeNull();
  });
});

describe('FacturasService.facturarPedido', function () {
  const avisos = {
    pedidoCreado: jest.fn(),
    pedidoCambiado: jest.fn(),
    pedidoListoParaEmpacar: jest.fn(),
  };
  let servicio: FacturasService;
  const repositorio = {
    siguienteNumero: jest.fn<Promise<number>, [Transaccion]>(),
    buscarPorPedido: jest.fn<Promise<FacturaConPedido | null>, [Transaccion, number]>(),
    crear: jest.fn<Promise<FacturaConPedido>, [Transaccion, DatosFacturaNueva]>(),
  };
  const pedidos = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    bloquearPedido: jest.fn<Promise<PedidoBloqueado | null>, [Transaccion, number]>(),
    buscarPedidoGestion: jest.fn<Promise<PedidoGestion | null>, [unknown, Transaccion?]>(),
  };

  function facturar(solicitud: Partial<SolicitudFacturarPedido> = {}) {
    return servicio.facturarPedido(3, {
      formaPago: 'financiado',
      plazoDias: 30,
      versionEsperada: VERSION.toISOString(),
      ...solicitud,
    });
  }

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    Object.values(pedidos).forEach(function (simulado) {
      simulado.mockReset();
    });
    avisos.pedidoCambiado.mockReset();
    avisos.pedidoListoParaEmpacar.mockReset();
    pedidos.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    pedidos.bloquearPedido.mockResolvedValue(bloqueado());
    pedidos.buscarPedidoGestion.mockResolvedValue(pedidoGestion());
    repositorio.buscarPorPedido.mockResolvedValue(null);
    repositorio.siguienteNumero.mockResolvedValue(8);
    repositorio.crear.mockImplementation(function (_tx, datos) {
      return Promise.resolve(facturaGuardada(datos));
    });
    const modulo = await Test.createTestingModule({
      providers: [
        FacturasService,
        { provide: AvisosPedidosService, useValue: avisos },
        { provide: FacturasRepository, useValue: repositorio },
        { provide: VentasRepository, useValue: pedidos },
      ],
    }).compile();
    servicio = modulo.get(FacturasService);
  });

  it('bloquea el pedido, toma el siguiente número y crea la factura con el total del pedido', async function () {
    const resultado = await facturar();

    expect(pedidos.bloquearPedido).toHaveBeenCalledWith(TX, 3);
    expect(pedidos.bloquearPedido.mock.invocationCallOrder[0]).toBeLessThan(
      repositorio.siguienteNumero.mock.invocationCallOrder[0],
    );
    const datos = repositorio.crear.mock.calls[0][1];
    expect(datos).toMatchObject({ numero: 8, pedidoId: 30, formaPago: 'financiado' });
    expect(datos.total.toString()).toBe('61800');
    expect(datos.fechaVencimiento?.toISOString()).toBe(
      calcularVencimiento(datos.fecha, 30).toISOString(),
    );
    expect(resultado.creada).toBe(true);
    expect(resultado.factura).toMatchObject({
      numero: 8,
      formaPago: 'financiado',
      plazoDias: 30,
      total: 61800,
      saldo: 61800,
      estado: 'pendiente',
      pedido: { numero: 3, estado: 'facturado' },
      cliente: { id: 2, nombre: 'Tienda La Esquina', tieneCuenta: false },
    });
    expect(JSON.stringify(resultado.factura)).not.toMatch(/costo/i);
  });

  it('de contado no lleva vencimiento', async function () {
    await facturar({ formaPago: 'contado', plazoDias: undefined });

    expect(repositorio.crear.mock.calls[0][1].fechaVencimiento).toBeNull();
  });

  it.each([
    ['de contado', { formaPago: 'contado' as const, plazoDias: undefined }],
    ['financiada con plazo en días', {}],
  ])('una factura %s sin plan no envía cuotas', async function (_caso, cambios) {
    await facturar(cambios);

    expect(repositorio.crear.mock.calls[0][1].cuotas).toEqual([]);
  });

  it('valida el plazo antes de abrir la transacción', async function () {
    await expect(facturar({ plazoDias: undefined })).rejects.toBeInstanceOf(BadRequestException);
    expect(pedidos.enTransaccion).not.toHaveBeenCalled();
  });

  it('un reintento con la misma forma de pago y plazo devuelve la factura sin crear otra', async function () {
    pedidos.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'facturado' }));
    repositorio.buscarPorPedido.mockResolvedValue(facturaGuardada({ numero: 5 }));

    const resultado = await facturar({ versionEsperada: '2020-01-01T00:00:00.000Z' });

    expect(resultado).toMatchObject({ creada: false, factura: { numero: 5 } });
    expect(repositorio.siguienteNumero).not.toHaveBeenCalled();
    expect(repositorio.crear).not.toHaveBeenCalled();
  });

  it.each([
    ['otra forma de pago', { formaPago: 'contado' as const, plazoDias: undefined }],
    ['otro plazo', { plazoDias: 15 }],
  ])('con %s responde 409 con la factura existente', async function (_caso, cambios) {
    pedidos.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'facturado' }));
    repositorio.buscarPorPedido.mockResolvedValue(facturaGuardada({ numero: 5 }));

    const error = await facturar(cambios).catch(function (motivo: unknown) {
      return motivo;
    });

    expect(error).toBeInstanceOf(PedidoFacturadoException);
    expect((error as PedidoFacturadoException).getResponse()).toMatchObject({
      statusCode: 409,
      message: 'Este pedido ya fue facturado',
      factura: { numero: 5, plazoDias: 30 },
    });
  });

  it('un pedido cancelado responde 409', async function () {
    pedidos.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'cancelado' }));

    await expect(facturar()).rejects.toThrow(
      new ConflictException(MENSAJE_PEDIDO_CANCELADO_NO_FACTURABLE),
    );
  });

  it('con otra versión responde 409 con el pedido y no toma número', async function () {
    const error = await facturar({ versionEsperada: '2026-10-14T14:00:00.000Z' }).catch(function (
      motivo: unknown,
    ) {
      return motivo;
    });

    expect(error).toBeInstanceOf(VersionCambiadaException);
    expect(repositorio.siguienteNumero).not.toHaveBeenCalled();
  });

  it('un pedido inexistente responde 404', async function () {
    pedidos.bloquearPedido.mockResolvedValue(null);

    await expect(facturar()).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('fecha de inicio del plan de cuotas', function () {
    const EMISION = new Date('2026-11-21T03:00:00.000Z');

    function facturarConPlan(fechaInicio: string) {
      return facturar({
        plazoDias: undefined,
        planCuotas: { periodicidad: 'mensual', numeroCuotas: 2, fechaInicio },
      });
    }

    beforeEach(function () {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
      jest.setSystemTime(EMISION);
    });

    afterEach(function () {
      jest.useRealTimers();
    });

    it('rechaza una fecha anterior al día de emisión en Bogotá sin crear la factura', async function () {
      await expect(facturarConPlan('2026-11-19')).rejects.toThrow(
        new BadRequestException(MENSAJE_PLAN_INICIO_ANTERIOR),
      );
      expect(repositorio.siguienteNumero).not.toHaveBeenCalled();
      expect(repositorio.crear).not.toHaveBeenCalled();
    });

    it('acepta el mismo día de emisión en Bogotá aunque en UTC ya sea el día siguiente', async function () {
      const resultado = await facturarConPlan('2026-11-20');

      expect(resultado.creada).toBe(true);
      const datos = repositorio.crear.mock.calls[0][1];
      expect(datos.fecha).toEqual(EMISION);
      expect(datos.fechaInicioCuotas?.toISOString()).toBe('2026-11-20T05:00:00.000Z');
      expect(datos.fechaVencimiento?.toISOString()).toBe('2026-12-21T04:59:59.999Z');
      expect(
        datos.cuotas.map(function (cuota) {
          return [
            cuota.numero,
            cuota.fecha.toISOString(),
            cuota.vencimiento.toISOString(),
            cuota.monto.toString(),
          ];
        }),
      ).toEqual(
        resultado.factura.planCuotas?.cuotas.map(function (cuota) {
          return [
            cuota.numero,
            inicioDelDia(cuota.fecha).toISOString(),
            cuota.vencimiento,
            String(cuota.monto),
          ];
        }),
      );
      expect(datos.cuotas[0].fecha.toISOString()).toBe('2026-11-20T05:00:00.000Z');
      expect(datos.cuotas[datos.cuotas.length - 1].vencimiento).toEqual(datos.fechaVencimiento);
    });

    it('acepta una fecha posterior', async function () {
      await expect(facturarConPlan('2027-01-15')).resolves.toMatchObject({ creada: true });
    });

    it('la fecha de emisión la fija el servidor, no la versión del pedido', async function () {
      jest.setSystemTime(new Date('2026-11-22T15:00:00.000Z'));

      await expect(facturarConPlan('2026-11-21')).rejects.toThrow(
        new BadRequestException(MENSAJE_PLAN_INICIO_ANTERIOR),
      );
    });

    it('el contado y el plazo en días no dependen de esta regla', async function () {
      await expect(facturar({ formaPago: 'contado', plazoDias: undefined })).resolves.toMatchObject(
        {
          creada: true,
        },
      );
      await expect(facturar()).resolves.toMatchObject({ creada: true });
    });

    it('un reintento con el mismo plan devuelve la factura existente aunque su inicio ya haya pasado', async function () {
      repositorio.buscarPorPedido.mockResolvedValue(
        facturaGuardada({
          fecha: new Date('2026-11-10T15:00:00.000Z'),
          fechaVencimiento: new Date('2027-01-11T04:59:59.999Z'),
          periodicidadCuotas: 'mensual',
          numeroCuotas: 2,
          fechaInicioCuotas: new Date('2026-11-10T05:00:00.000Z'),
        }),
      );

      const resultado = await facturarConPlan('2026-11-10');

      expect(resultado.creada).toBe(false);
      expect(resultado.factura.planCuotas).toMatchObject({ fechaInicio: '2026-11-10' });
      expect(repositorio.crear).not.toHaveBeenCalled();
    });
  });

  describe('aviso de pedido listo para empacar', function () {
    it('al facturar avisa una vez, después de la transacción, con el número y el creador', async function () {
      await facturar();

      expect(avisos.pedidoListoParaEmpacar).toHaveBeenCalledTimes(1);
      expect(avisos.pedidoListoParaEmpacar).toHaveBeenCalledWith({ numero: 3, creadoPorId: 4 });
      expect(pedidos.enTransaccion.mock.invocationCallOrder[0]).toBeLessThan(
        avisos.pedidoListoParaEmpacar.mock.invocationCallOrder[0],
      );
    });

    it('si la transacción no se confirma no avisa', async function () {
      pedidos.enTransaccion.mockImplementation(async function (operacion) {
        await operacion(TX);
        throw new Error('fallo al confirmar');
      });

      await expect(facturar()).rejects.toThrow('fallo al confirmar');
      expect(avisos.pedidoListoParaEmpacar).not.toHaveBeenCalled();
    });

    it('un reintento que no cambia el estado o un error no avisan', async function () {
      pedidos.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'facturado' }));
      repositorio.buscarPorPedido.mockResolvedValue(facturaGuardada({ numero: 5 }));
      await facturar({ versionEsperada: '2020-01-01T00:00:00.000Z' });
      pedidos.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'cancelado' }));
      repositorio.buscarPorPedido.mockResolvedValue(null);
      await expect(facturar()).rejects.toBeInstanceOf(ConflictException);
      pedidos.bloquearPedido.mockResolvedValue(null);
      await expect(facturar()).rejects.toBeInstanceOf(NotFoundException);

      expect(avisos.pedidoListoParaEmpacar).not.toHaveBeenCalled();
      expect(avisos.pedidoCambiado).not.toHaveBeenCalled();
    });
  });
});
