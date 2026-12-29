import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ErrorPrecioCambiado, SolicitudCrearPedidoCliente } from '@almacenity/tipos';
import { Prisma, type CatalogoMayorista } from '../generated/prisma/client';
import type {
  Transaccion,
  VarianteBloqueada,
} from '../inventario/movimientos/movimientos.repository';
import {
  ReservasService,
  StockInsuficienteException,
} from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type DatosPedidoNuevo,
  type PedidoCreado,
  type PrecioProducto,
  type DescuentoProducto,
} from './ventas.repository';
import {
  MENSAJE_CLAVE_AJENA,
  MENSAJE_PRECIO_CAMBIADO,
  MENSAJE_SIN_CLIENTE,
  PrecioCambiadoException,
  VentasService,
} from './ventas.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const CLAVE = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const AYER = new Date(Date.now() - 86_400_000);
const MANANA = new Date(Date.now() + 86_400_000);
const FECHA = new Date('2026-10-13T15:00:00.000Z');

function crearVariante(id: number, cambios: Partial<VarianteBloqueada> = {}): VarianteBloqueada {
  return {
    id,
    nombre: 'Única',
    stockActual: 10,
    stockReservado: 0,
    costoPromedio: new Prisma.Decimal('100'),
    activa: true,
    productoId: id * 10,
    productoCodigo: `P-${id}`,
    productoNombre: `Producto ${id}`,
    productoActivo: true,
    manejaVariantes: false,
    ...cambios,
  };
}

function precio(productoId: number, valor: string, vigenteDesde = AYER): PrecioProducto {
  return { productoId, precio: new Prisma.Decimal(valor), vigenteDesde };
}

function pedidoGuardado(
  datos: Pick<DatosPedidoNuevo, 'clienteId' | 'total' | 'nota' | 'detalles'>,
  id = 7,
): PedidoCreado {
  return {
    id,
    empresaId: 1,
    numero: 100 + id,
    clienteId: datos.clienteId,
    distribuidorId: null,
    empacadorId: null,
    creadoPorId: 5,
    estado: 'pendiente',
    total: datos.total,
    fechaEmpaque: null,
    fechaEntrega: null,
    nota: datos.nota,
    claveIdempotencia: CLAVE,
    origen: 'persona',
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    mayorista: false,
    motivoCancelacion: null,
    canceladoPorId: null,
    fechaCancelacion: null,
    cliente: {
      id: datos.clienteId,
      nombre: 'Cliente de prueba',
      telefono: '3000000004',
      direccion: 'Calle 1 # 1-01',
      usuarioId: 5,
    },
    detalles: datos.detalles.map(function (detalle) {
      return {
        varianteId: detalle.varianteId,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario,
        variante: {
          nombre: 'Única',
          producto: {
            codigo: `P-${detalle.varianteId}`,
            nombre: `Producto ${detalle.varianteId}`,
            manejaVariantes: false,
          },
        },
      };
    }),
  };
}

function errorUnicoClave(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        cause: { table: 'pedidos', constraint: { fields: ['clave_idempotencia'] } },
      },
    },
  });
}

async function capturar(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

describe('VentasService.crearPedidoCliente', function () {
  let servicio: VentasService;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    buscarClienteDeUsuario: jest.fn<
      Promise<{ id: number; empresaId: number; activo: boolean } | null>,
      [number, Transaccion?]
    >(),
    bloquearClave: jest.fn<Promise<void>, [Transaccion, string]>(),
    buscarPedidoPorClave: jest.fn<Promise<PedidoCreado | null>, [string, Transaccion?]>(),
    buscarPreciosVigentes: jest.fn<Promise<PrecioProducto[]>, [Transaccion, number[], Date]>(),
    buscarDescuentos: jest.fn<Promise<DescuentoProducto[]>, [Transaccion, number[]]>(),
    buscarCatalogoMayorista: jest.fn<Promise<CatalogoMayorista | null>, [Transaccion]>(),
    siguienteNumeroPedido: jest.fn<Promise<number>, [Transaccion, number]>(),
    crearPedido: jest.fn<Promise<PedidoCreado>, [Transaccion, DatosPedidoNuevo]>(),
  };
  const reservas = {
    reservar: jest.fn<Promise<VarianteBloqueada[]>, [Transaccion, unknown[]]>(),
  };
  const avisos = { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() };

  function solicitud(
    cambios: Partial<SolicitudCrearPedidoCliente> = {},
  ): SolicitudCrearPedidoCliente {
    return {
      lineas: [
        { varianteId: 1, cantidad: 3, precioEsperado: 9900.1 },
        { varianteId: 2, cantidad: 2, precioEsperado: 0.2 },
      ],
      claveIdempotencia: CLAVE,
      ...cambios,
    };
  }

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarDescuentos.mockResolvedValue([]);
    reservas.reservar.mockReset();
    avisos.pedidoCreado.mockReset();
    avisos.pedidoCambiado.mockReset();
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 3, empresaId: 1, activo: true });
    repositorio.bloquearClave.mockResolvedValue(undefined);
    repositorio.siguienteNumeroPedido.mockResolvedValue(41);
    repositorio.buscarPedidoPorClave.mockResolvedValue(null);
    reservas.reservar.mockResolvedValue([
      crearVariante(1, { costoPromedio: new Prisma.Decimal('6500.55') }),
      crearVariante(2, { costoPromedio: new Prisma.Decimal('0.07') }),
    ]);
    repositorio.buscarPreciosVigentes.mockResolvedValue([
      precio(10, '8000', new Date(AYER.getTime() - 86_400_000)),
      precio(10, '9900.10'),
      precio(10, '12000', MANANA),
      precio(20, '0.20'),
    ]);
    repositorio.crearPedido.mockImplementation(function (_tx, datos) {
      return Promise.resolve(pedidoGuardado(datos));
    });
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

  it('reserva dentro de la transacción y calcula el total en centavos', async function () {
    const resultado = await servicio.crearPedidoCliente(solicitud({ nota: '  Llamar antes  ' }), 5);

    expect(reservas.reservar).toHaveBeenCalledWith(TX, solicitud().lineas);
    const datos = repositorio.crearPedido.mock.calls[0][1];
    expect(datos.total.toString()).toBe('29700.7');
    expect(repositorio.siguienteNumeroPedido).toHaveBeenCalledWith(TX, 1);
    expect(datos).toMatchObject({
      empresaId: 1,
      numero: 41,
      clienteId: 3,
      creadoPorId: 5,
      nota: 'Llamar antes',
      claveIdempotencia: CLAVE,
      origen: 'persona',
    });
    expect(resultado.creado).toBe(true);
    expect(resultado.pedido).toEqual({
      id: 7,
      numero: 107,
      estado: 'pendiente',
      fecha: FECHA.toISOString(),
      nota: 'Llamar antes',
      mayorista: false,
      total: 29700.7,
      lineas: [
        {
          varianteId: 1,
          codigo: 'P-1',
          nombre: 'Producto 1',
          variante: null,
          cantidad: 3,
          precioUnitario: 9900.1,
          subtotal: 29700.3,
        },
        {
          varianteId: 2,
          codigo: 'P-2',
          nombre: 'Producto 2',
          variante: null,
          cantidad: 2,
          precioUnitario: 0.2,
          subtotal: 0.4,
        },
      ],
    });
  });

  it('copia el precio vigente y el costo promedio de la variante bloqueada en cada detalle', async function () {
    await servicio.crearPedidoCliente(solicitud(), 5);

    const detalles = repositorio.crearPedido.mock.calls[0][1].detalles;
    expect(
      detalles.map(function (detalle) {
        return [
          detalle.varianteId,
          detalle.cantidad,
          detalle.precioUnitario.toString(),
          detalle.costoUnitario.toString(),
        ];
      }),
    ).toEqual([
      [1, 3, '9900.1', '6500.55'],
      [2, 2, '0.2', '0.07'],
    ]);
  });

  it('la respuesta no incluye costos', async function () {
    const resultado = await servicio.crearPedidoCliente(solicitud(), 5);

    expect(JSON.stringify(resultado.pedido)).not.toMatch(/costo/i);
  });

  it('responde 409 con todas las líneas cuyo precio cambió y no crea el pedido', async function () {
    repositorio.buscarPreciosVigentes.mockResolvedValue([precio(10, '9950'), precio(20, '0.30')]);

    const error = await capturar(servicio.crearPedidoCliente(solicitud(), 5));

    expect(error).toBeInstanceOf(PrecioCambiadoException);
    expect((error as PrecioCambiadoException).getStatus()).toBe(409);
    expect((error as PrecioCambiadoException).getResponse() as ErrorPrecioCambiado).toEqual({
      statusCode: 409,
      message: MENSAJE_PRECIO_CAMBIADO,
      error: 'Conflict',
      lineas: [
        { varianteId: 1, nombre: 'Producto 1', precioEsperado: 9900.1, precioActual: 9950 },
        { varianteId: 2, nombre: 'Producto 2', precioEsperado: 0.2, precioActual: 0.3 },
      ],
    });
    expect(repositorio.crearPedido).not.toHaveBeenCalled();
  });

  describe('catálogo mayorista', function () {
    const CODIGO = 'a'.repeat(32);

    function catalogo(cambios: Partial<CatalogoMayorista> = {}): CatalogoMayorista {
      return {
        empresaId: 1,
        activo: true,
        codigo: CODIGO,
        descuentoPorcentaje: new Prisma.Decimal('20'),
        compraMinima: null,
        creadoEn: FECHA,
        actualizadoEn: FECHA,
        ...cambios,
      };
    }

    const LINEAS = [
      { varianteId: 1, cantidad: 2, precioEsperado: 7920.08 },
      { varianteId: 2, cantidad: 10, precioEsperado: 0.15 },
    ];

    beforeEach(function () {
      repositorio.buscarCatalogoMayorista.mockResolvedValue(catalogo());
      repositorio.buscarDescuentos.mockResolvedValue([
        { id: 10, descuentoPorcentaje: null, precioMayorista: null },
        { id: 20, descuentoPorcentaje: null, precioMayorista: new Prisma.Decimal('0.15') },
      ]);
    });

    it('usa el precio propio del producto o el descuento general y marca el pedido', async function () {
      await servicio.crearPedidoCliente(solicitud({ lineas: LINEAS, codigoMayorista: CODIGO }), 5);

      const datos = repositorio.crearPedido.mock.calls[0][1];
      expect(datos.mayorista).toBe(true);
      expect(datos.total.toString()).toBe('15841.66');
    });

    it('sin el código del enlace cobra el precio normal', async function () {
      const error = await capturar(servicio.crearPedidoCliente(solicitud({ lineas: LINEAS }), 5));

      expect(error).toBeInstanceOf(PrecioCambiadoException);
      expect(repositorio.buscarCatalogoMayorista).not.toHaveBeenCalled();
    });

    it.each([
      ['inactivo', { activo: false }],
      ['con otro código', { codigo: 'b'.repeat(32) }],
    ])('rechaza un catálogo %s antes de reservar', async function (_caso, cambios) {
      repositorio.buscarCatalogoMayorista.mockResolvedValue(catalogo(cambios));

      const error = await capturar(
        servicio.crearPedidoCliente(solicitud({ lineas: LINEAS, codigoMayorista: CODIGO }), 5),
      );

      expect(error).toBeInstanceOf(ConflictException);
      expect(reservas.reservar).not.toHaveBeenCalled();
    });

    it('exige la compra mínima, incluido el valor exacto', async function () {
      repositorio.buscarCatalogoMayorista.mockResolvedValue(
        catalogo({ compraMinima: new Prisma.Decimal('15841.67') }),
      );
      const error = await capturar(
        servicio.crearPedidoCliente(solicitud({ lineas: LINEAS, codigoMayorista: CODIGO }), 5),
      );
      expect(error).toBeInstanceOf(BadRequestException);
      expect(repositorio.crearPedido).not.toHaveBeenCalled();

      repositorio.buscarCatalogoMayorista.mockResolvedValue(
        catalogo({ compraMinima: new Prisma.Decimal('15841.66') }),
      );
      await servicio.crearPedidoCliente(solicitud({ lineas: LINEAS, codigoMayorista: CODIGO }), 5);
      expect(repositorio.crearPedido).toHaveBeenCalledTimes(1);
    });
  });

  describe('descuentos', function () {
    function descuento(id: number, valor: string | null): DescuentoProducto {
      return {
        id,
        descuentoPorcentaje: valor === null ? null : new Prisma.Decimal(valor),
        precioMayorista: null,
      };
    }

    it('valida y copia el precio final con descuento en cada línea', async function () {
      repositorio.buscarDescuentos.mockResolvedValue([descuento(10, '10'), descuento(20, null)]);

      const resultado = await servicio.crearPedidoCliente(
        solicitud({
          lineas: [
            { varianteId: 1, cantidad: 3, precioEsperado: 8910.09 },
            { varianteId: 2, cantidad: 2, precioEsperado: 0.2 },
          ],
        }),
        5,
      );

      expect(repositorio.buscarDescuentos).toHaveBeenCalledWith(TX, [10, 20]);
      const datos = repositorio.crearPedido.mock.calls[0][1];
      expect(
        datos.detalles.map(function (detalle) {
          return detalle.precioUnitario.toString();
        }),
      ).toEqual(['8910.09', '0.2']);
      expect(datos.total.toString()).toBe('26730.67');
      expect(resultado.creado).toBe(true);
    });

    it('si el cliente espera el precio normal de un producto rebajado, responde 409 con el final', async function () {
      repositorio.buscarDescuentos.mockResolvedValue([descuento(10, '10')]);

      const error = await capturar(servicio.crearPedidoCliente(solicitud(), 5));

      expect((error as PrecioCambiadoException).lineas).toEqual([
        { varianteId: 1, nombre: 'Producto 1', precioEsperado: 9900.1, precioActual: 8910.09 },
      ]);
      expect(repositorio.crearPedido).not.toHaveBeenCalled();
    });

    it('si el descuento se retiró antes de confirmar, el precio rebajado esperado responde 409', async function () {
      repositorio.buscarDescuentos.mockResolvedValue([descuento(10, null)]);

      const error = await capturar(
        servicio.crearPedidoCliente(
          solicitud({ lineas: [{ varianteId: 1, cantidad: 1, precioEsperado: 8910.09 }] }),
          5,
        ),
      );

      expect((error as PrecioCambiadoException).lineas).toEqual([
        { varianteId: 1, nombre: 'Producto 1', precioEsperado: 8910.09, precioActual: 9900.1 },
      ]);
    });

    it('un 100 % de descuento deja la línea en 0', async function () {
      repositorio.buscarDescuentos.mockResolvedValue([descuento(10, '100')]);

      await servicio.crearPedidoCliente(
        solicitud({ lineas: [{ varianteId: 1, cantidad: 2, precioEsperado: 0 }] }),
        5,
      );

      expect(repositorio.crearPedido.mock.calls[0][1].total.toString()).toBe('0');
    });
  });

  it('un producto sin precio vigente cuenta como precio cambiado', async function () {
    repositorio.buscarPreciosVigentes.mockResolvedValue([
      precio(10, '9900.10'),
      precio(20, '1', MANANA),
    ]);

    const error = await capturar(servicio.crearPedidoCliente(solicitud(), 5));

    expect((error as PrecioCambiadoException).lineas).toEqual([
      { varianteId: 2, nombre: 'Producto 2', precioEsperado: 0.2, precioActual: null },
    ]);
  });

  it('propaga el 409 de stock de la reserva sin crear el pedido', async function () {
    reservas.reservar.mockRejectedValue(new StockInsuficienteException([]));

    await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toBeInstanceOf(
      StockInsuficienteException,
    );
    expect(repositorio.crearPedido).not.toHaveBeenCalled();
  });

  it('rechaza variantes repetidas con 400 antes de abrir la transacción', async function () {
    const error = await capturar(
      servicio.crearPedidoCliente(
        solicitud({
          lineas: [
            { varianteId: 1, cantidad: 1, precioEsperado: 1 },
            { varianteId: 1, cantidad: 2, precioEsperado: 1 },
          ],
        }),
        5,
      ),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(repositorio.enTransaccion).not.toHaveBeenCalled();
  });

  describe('cliente del usuario', function () {
    it('sin registro en clientes responde 403 con un mensaje claro', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue(null);

      const error = await capturar(servicio.crearPedidoCliente(solicitud(), 5));

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).message).toBe(MENSAJE_SIN_CLIENTE);
      expect(reservas.reservar).not.toHaveBeenCalled();
    });

    it('con el cliente inactivo responde 403', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 3, empresaId: 1, activo: false });

      await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(reservas.reservar).not.toHaveBeenCalled();
    });
  });

  describe('idempotencia', function () {
    const existente = pedidoGuardado({
      clienteId: 3,
      total: new Prisma.Decimal('19800.2'),
      nota: null,
      detalles: [
        {
          varianteId: 1,
          cantidad: 2,
          precioUnitario: new Prisma.Decimal('9900.1'),
          costoUnitario: new Prisma.Decimal('1'),
        },
      ],
    });

    it('bloquea la clave antes de buscarla dentro de la transacción', async function () {
      await servicio.crearPedidoCliente(solicitud(), 5);

      expect(repositorio.bloquearClave).toHaveBeenCalledWith(TX, CLAVE);
      expect(repositorio.buscarPedidoPorClave).toHaveBeenCalledWith(CLAVE, TX);
      expect(repositorio.bloquearClave.mock.invocationCallOrder[0]).toBeLessThan(
        repositorio.buscarPedidoPorClave.mock.invocationCallOrder[0],
      );
    });

    it('con la misma clave del mismo cliente devuelve el pedido existente sin reservar', async function () {
      repositorio.buscarPedidoPorClave.mockResolvedValue(existente);

      const resultado = await servicio.crearPedidoCliente(solicitud(), 5);

      expect(resultado.creado).toBe(false);
      expect(resultado.pedido).toMatchObject({ id: 7, numero: 107, total: 19800.2 });
      expect(reservas.reservar).not.toHaveBeenCalled();
      expect(repositorio.crearPedido).not.toHaveBeenCalled();
    });

    it('con la clave de un pedido creado por otro usuario responde 409', async function () {
      repositorio.buscarPedidoPorClave.mockResolvedValue({ ...existente, creadoPorId: 99 });

      const error = await capturar(servicio.crearPedidoCliente(solicitud(), 5));

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).toBe(MENSAJE_CLAVE_AJENA);
      expect(reservas.reservar).not.toHaveBeenCalled();
    });

    it('si el índice único rechaza la clave en una carrera devuelve el pedido existente', async function () {
      repositorio.crearPedido.mockRejectedValue(errorUnicoClave());
      repositorio.buscarPedidoPorClave.mockResolvedValueOnce(null).mockResolvedValueOnce(existente);

      const resultado = await servicio.crearPedidoCliente(solicitud(), 5);

      expect(resultado).toMatchObject({ creado: false, pedido: { id: 7 } });
      expect(repositorio.buscarPedidoPorClave).toHaveBeenLastCalledWith(CLAVE);
    });

    it('si en la carrera la clave quedó en un pedido de otro usuario responde 409', async function () {
      repositorio.crearPedido.mockRejectedValue(errorUnicoClave());
      repositorio.buscarPedidoPorClave
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...existente, creadoPorId: 99 });

      await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toThrow(
        MENSAJE_CLAVE_AJENA,
      );
    });
  });

  describe('avisos de pedido nuevo', function () {
    it('avisa una sola vez, después de confirmar la transacción, con el número y el creador', async function () {
      let confirmada = false;
      repositorio.enTransaccion.mockImplementation(async function (operacion) {
        const resultado = await operacion(TX);
        expect(avisos.pedidoCreado).not.toHaveBeenCalled();
        confirmada = true;
        return resultado;
      });
      avisos.pedidoCreado.mockImplementation(function () {
        expect(confirmada).toBe(true);
      });

      await servicio.crearPedidoCliente(solicitud(), 5);

      expect(avisos.pedidoCreado).toHaveBeenCalledTimes(1);
      expect(avisos.pedidoCreado).toHaveBeenCalledWith(
        expect.objectContaining({ numero: 107, creadoPorId: 5 }),
      );
    });

    it('si la transacción falla no avisa', async function () {
      reservas.reservar.mockRejectedValue(new StockInsuficienteException([]));

      await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toBeInstanceOf(
        StockInsuficienteException,
      );
      expect(avisos.pedidoCreado).not.toHaveBeenCalled();
    });

    it('si la confirmación de la transacción falla no avisa', async function () {
      repositorio.enTransaccion.mockImplementation(async function (operacion) {
        await operacion(TX);
        throw new Error('fallo al confirmar');
      });

      await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toThrow(
        'fallo al confirmar',
      );
      expect(avisos.pedidoCreado).not.toHaveBeenCalled();
    });

    it('si el precio cambió no avisa', async function () {
      repositorio.buscarPreciosVigentes.mockResolvedValue([precio(10, '1'), precio(20, '1')]);

      await expect(servicio.crearPedidoCliente(solicitud(), 5)).rejects.toBeInstanceOf(
        PrecioCambiadoException,
      );
      expect(avisos.pedidoCreado).not.toHaveBeenCalled();
    });

    it('un reintento idempotente no vuelve a avisar', async function () {
      repositorio.buscarPedidoPorClave.mockResolvedValue(
        pedidoGuardado({ clienteId: 3, total: new Prisma.Decimal('1'), nota: null, detalles: [] }),
      );

      await servicio.crearPedidoCliente(solicitud(), 5);

      expect(avisos.pedidoCreado).not.toHaveBeenCalled();
    });

    it('en la carrera de la clave única no avisa', async function () {
      repositorio.crearPedido.mockRejectedValue(errorUnicoClave());
      repositorio.buscarPedidoPorClave.mockResolvedValueOnce(null).mockResolvedValueOnce(
        pedidoGuardado({
          clienteId: 3,
          total: new Prisma.Decimal('1'),
          nota: null,
          detalles: [],
        }),
      );

      await servicio.crearPedidoCliente(solicitud(), 5);

      expect(avisos.pedidoCreado).not.toHaveBeenCalled();
    });
  });
});
