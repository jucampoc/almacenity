import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { SolicitudCrearPedidoPorCliente } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import type {
  Transaccion,
  VarianteBloqueada,
} from '../inventario/movimientos/movimientos.repository';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type DatosPedidoNuevo,
  type PedidoCreado,
  type PrecioProducto,
  type DescuentoProducto,
} from './ventas.repository';
import {
  MENSAJE_CLAVE_AJENA,
  MENSAJE_CLIENTE_NO_DISPONIBLE,
  VentasService,
  type AutorPedido,
} from './ventas.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const CLAVE = '0b8e6a52-6a0f-4c1e-9d2a-3f4b5c6d7e8f';
const FECHA = new Date('2026-10-13T15:00:00.000Z');
const DISTRIBUIDOR = 4;
const ENCARGADA = 2;

const SOLICITUD: SolicitudCrearPedidoPorCliente = {
  clienteId: 2,
  lineas: [{ varianteId: 1, cantidad: 3, precioEsperado: 9900 }],
  claveIdempotencia: CLAVE,
};

function pedidoCreado(cambios: Partial<PedidoCreado> = {}): PedidoCreado {
  return {
    id: 11,
    empresaId: 1,
    numero: 11,
    clienteId: 2,
    distribuidorId: null,
    empacadorId: null,
    creadoPorId: DISTRIBUIDOR,
    estado: 'pendiente',
    total: new Prisma.Decimal('29700'),
    fechaEmpaque: null,
    fechaEntrega: null,
    nota: null,
    claveIdempotencia: CLAVE,
    origen: 'persona',
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    mayorista: false,
    motivoCancelacion: null,
    canceladoPorId: null,
    fechaCancelacion: null,
    cliente: {
      id: 2,
      nombre: 'Tienda La Esquina',
      telefono: '3000000101',
      direccion: 'Calle 10 # 5-20',
      usuarioId: null,
    },
    detalles: [
      {
        varianteId: 1,
        cantidad: 3,
        precioUnitario: new Prisma.Decimal('9900'),
        variante: {
          nombre: 'Única',
          producto: { codigo: 'P-001', nombre: 'Escoba plástica', manejaVariantes: false },
        },
      },
    ],
    ...cambios,
  };
}

function variante(): VarianteBloqueada {
  return {
    id: 1,
    nombre: 'Única',
    stockActual: 40,
    stockReservado: 0,
    costoPromedio: new Prisma.Decimal('6500'),
    activa: true,
    productoId: 10,
    productoCodigo: 'P-001',
    productoNombre: 'Escoba plástica',
    productoActivo: true,
    manejaVariantes: false,
  };
}

describe('VentasService.crearPedidoPorCliente', function () {
  let servicio: VentasService;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    buscarClientePorId: jest.fn<
      Promise<{ id: number; empresaId: number; activo: boolean } | null>,
      [number, Transaccion]
    >(),
    buscarClienteDeUsuario: jest.fn(),
    bloquearClave: jest.fn<Promise<void>, [Transaccion, string]>(),
    buscarPedidoPorClave: jest.fn<Promise<PedidoCreado | null>, [string, Transaccion?]>(),
    buscarPreciosVigentes: jest.fn<Promise<PrecioProducto[]>, [Transaccion, number[], Date]>(),
    buscarDescuentos: jest.fn<Promise<DescuentoProducto[]>, [Transaccion, number[]]>(),
    siguienteNumeroPedido: jest.fn<Promise<number>, [Transaccion, number]>(),
    crearPedido: jest.fn<Promise<PedidoCreado>, [Transaccion, DatosPedidoNuevo]>(),
  };
  const reservas = {
    reservar: jest.fn<Promise<VarianteBloqueada[]>, [Transaccion, unknown[]]>(),
  };
  const avisos = { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() };

  beforeEach(async function () {
    avisos.pedidoCreado.mockReset();
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarDescuentos.mockResolvedValue([]);
    reservas.reservar.mockReset();
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    repositorio.buscarClientePorId.mockResolvedValue({ id: 2, empresaId: 1, activo: true });
    repositorio.bloquearClave.mockResolvedValue(undefined);
    repositorio.siguienteNumeroPedido.mockResolvedValue(41);
    repositorio.buscarPedidoPorClave.mockResolvedValue(null);
    repositorio.buscarPreciosVigentes.mockResolvedValue([
      { productoId: 10, precio: new Prisma.Decimal('9900'), vigenteDesde: new Date(0) },
    ]);
    repositorio.crearPedido.mockResolvedValue(pedidoCreado());
    reservas.reservar.mockResolvedValue([variante()]);
    const modulo = await Test.createTestingModule({
      providers: [
        VentasService,
        { provide: AvisosPedidosService, useValue: avisos },
        { provide: VentasRepository, useValue: repositorio },
        { provide: ReservasService, useValue: reservas },
      ],
    }).compile();
    servicio = modulo.get(VentasService);
  });

  it('llama a la creación compartida con el empleado como creador y el cliente pedido', async function () {
    const crear = jest.spyOn(servicio, 'crearPedido');

    await servicio.crearPedidoPorCliente(SOLICITUD, DISTRIBUIDOR);

    expect(crear).toHaveBeenCalledTimes(1);
    const [solicitud, autor] = crear.mock.calls[0] as [unknown, AutorPedido];
    expect(solicitud).toBe(SOLICITUD);
    expect(autor.creadoPorId).toBe(DISTRIBUIDOR);
    expect(repositorio.buscarClientePorId).toHaveBeenCalledWith(2, TX);
    expect(repositorio.buscarClienteDeUsuario).not.toHaveBeenCalled();
    expect(repositorio.crearPedido.mock.calls[0][1]).toMatchObject({
      clienteId: 2,
      creadoPorId: DISTRIBUIDOR,
      origen: 'persona',
    });
    expect(repositorio.crearPedido.mock.calls[0][1]).not.toHaveProperty('distribuidorId');
  });

  it('avisa el pedido nuevo creado por el empleado, con él como creador para excluirlo', async function () {
    await servicio.crearPedidoPorCliente(SOLICITUD, DISTRIBUIDOR);

    expect(avisos.pedidoCreado).toHaveBeenCalledTimes(1);
    expect(avisos.pedidoCreado).toHaveBeenCalledWith(
      expect.objectContaining({ creadoPorId: pedidoCreado().creadoPorId }),
    );
  });

  it('el pedido del cliente usa la misma creación con el usuario como creador', async function () {
    const crear = jest.spyOn(servicio, 'crearPedido');
    repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 1, empresaId: 1, activo: true });

    await servicio.crearPedidoCliente(SOLICITUD, 5);

    const [, autor] = crear.mock.calls[0] as [unknown, AutorPedido];
    expect(autor.creadoPorId).toBe(5);
    expect(repositorio.buscarClienteDeUsuario).toHaveBeenCalledWith(5, TX);
    expect(repositorio.crearPedido.mock.calls[0][1]).toMatchObject({
      clienteId: 1,
      creadoPorId: 5,
    });
  });

  it('responde el pedido con su cliente y sin costos', async function () {
    const resultado = await servicio.crearPedidoPorCliente(SOLICITUD, DISTRIBUIDOR);

    expect(resultado.creado).toBe(true);
    expect(resultado.pedido).toMatchObject({
      numero: 11,
      estado: 'pendiente',
      total: 29700,
      cliente: {
        id: 2,
        nombre: 'Tienda La Esquina',
        telefono: '3000000101',
        direccion: 'Calle 10 # 5-20',
        tieneCuenta: false,
      },
    });
    expect(JSON.stringify(resultado.pedido)).not.toMatch(/costo|creadoPor|usuarioId/i);
  });

  it.each([
    ['inexistente', null],
    ['inactivo', { id: 2, empresaId: 1, activo: false }],
  ])('un cliente %s responde 400 sin reservar', async function (_caso, cliente) {
    repositorio.buscarClientePorId.mockResolvedValue(cliente);

    await expect(servicio.crearPedidoPorCliente(SOLICITUD, DISTRIBUIDOR)).rejects.toThrow(
      new BadRequestException(MENSAJE_CLIENTE_NO_DISPONIBLE),
    );
    expect(reservas.reservar).not.toHaveBeenCalled();
  });

  describe('idempotencia por (clave, creado_por)', function () {
    it('la misma clave del mismo empleado devuelve el pedido existente sin reservar', async function () {
      repositorio.buscarPedidoPorClave.mockResolvedValue(pedidoCreado());

      const resultado = await servicio.crearPedidoPorCliente(
        { ...SOLICITUD, clienteId: 3 },
        DISTRIBUIDOR,
      );

      expect(resultado.creado).toBe(false);
      expect(resultado.pedido.cliente.id).toBe(2);
      expect(reservas.reservar).not.toHaveBeenCalled();
    });

    it('la misma clave de otro empleado responde 409', async function () {
      repositorio.buscarPedidoPorClave.mockResolvedValue(pedidoCreado());

      await expect(servicio.crearPedidoPorCliente(SOLICITUD, ENCARGADA)).rejects.toThrow(
        new ConflictException(MENSAJE_CLAVE_AJENA),
      );
      expect(reservas.reservar).not.toHaveBeenCalled();
    });

    it('en la carrera del índice único compara con el creador', async function () {
      repositorio.crearPedido.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.0',
          meta: {
            driverAdapterError: {
              cause: { table: 'pedidos', constraint: { fields: ['clave_idempotencia'] } },
            },
          },
        }),
      );
      repositorio.buscarPedidoPorClave
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(pedidoCreado({ creadoPorId: ENCARGADA }));

      await expect(servicio.crearPedidoPorCliente(SOLICITUD, DISTRIBUIDOR)).rejects.toThrow(
        MENSAJE_CLAVE_AJENA,
      );
    });
  });
});
