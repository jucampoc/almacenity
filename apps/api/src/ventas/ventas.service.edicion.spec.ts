import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  PERMISOS_DESARROLLADOR,
  PERMISOS_ROL_PREDETERMINADO,
  type SolicitudEditarPedido,
} from '@almacenity/tipos';
import { Prisma, type CatalogoMayorista } from '../generated/prisma/client';
import type {
  Transaccion,
  VarianteBloqueada,
} from '../inventario/movimientos/movimientos.repository';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type CambiosEdicion,
  type DatosCancelacion,
  type PedidoBloqueado,
  type PedidoGestion,
  type PrecioProducto,
  type DescuentoProducto,
} from './ventas.repository';
import {
  MENSAJE_FACTURADO_NO_CANCELABLE,
  MENSAJE_MOTIVO_OBLIGATORIO,
  MENSAJE_PEDIDO_AJENO,
  MENSAJE_PEDIDO_CANCELADO,
  MENSAJE_PEDIDO_INEXISTENTE,
  MENSAJE_PEDIDO_NO_EDITABLE,
  MENSAJE_PRECIO_CAMBIADO,
  PrecioCambiadoException,
  VentasService,
  VersionCambiadaException,
  calcularDiferencias,
  esEdicionIdentica,
  verificarAcceso,
  type ActorPedido,
} from './ventas.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const VERSION = new Date('2026-10-14T15:00:00.123Z');
const CLIENTE_USUARIO = 5;
const DISTRIBUIDOR = 4;
const ACTOR_CLIENTE: ActorPedido = { tipo: 'cliente', usuarioId: CLIENTE_USUARIO, clienteId: 1 };

function detalle(varianteId: number, cantidad: number, precio: string, costo = '100') {
  return {
    id: 500 + varianteId,
    varianteId,
    cantidad,
    precioUnitario: new Prisma.Decimal(precio),
    costoUnitario: new Prisma.Decimal(costo),
    variante: {
      nombre: 'Única',
      producto: {
        codigo: `P-${varianteId}`,
        nombre: `Producto ${varianteId}`,
        manejaVariantes: false,
      },
    },
  };
}

function pedido(cambios: Partial<PedidoGestion> = {}): PedidoGestion {
  return {
    id: 30,
    empresaId: 1,
    numero: 3,
    clienteId: 1,
    distribuidorId: null,
    empacadorId: null,
    creadoPorId: DISTRIBUIDOR,
    estado: 'pendiente',
    total: new Prisma.Decimal('41800'),
    fechaEmpaque: null,
    fechaEntrega: null,
    nota: 'Llamar antes',
    claveIdempotencia: 'c',
    origen: 'persona',
    mayorista: false,
    motivoCancelacion: null,
    canceladoPorId: null,
    fechaCancelacion: null,
    creadoEn: VERSION,
    actualizadoEn: VERSION,
    factura: null,
    cliente: {
      id: 1,
      nombre: 'Cliente de prueba',
      telefono: '3000000004',
      direccion: 'Calle 1',
      usuarioId: CLIENTE_USUARIO,
    },
    creadoPor: { id: DISTRIBUIDOR, nombre: 'Distribuidor' },
    canceladoPor: null,
    detalles: [detalle(1, 2, '9900'), detalle(3, 1, '22000')],
    ...cambios,
  };
}

function bloqueado(cambios: Partial<PedidoBloqueado> = {}): PedidoBloqueado {
  return {
    id: 30,
    empresaId: 1,
    estado: 'pendiente',
    clienteId: 1,
    creadoPorId: DISTRIBUIDOR,
    ...cambios,
  };
}

function variante(id: number, productoId: number, costo: string): VarianteBloqueada {
  return {
    id,
    nombre: 'Única',
    stockActual: 50,
    stockReservado: 0,
    costoPromedio: new Prisma.Decimal(costo),
    activa: true,
    productoId,
    productoCodigo: `P-${id}`,
    productoNombre: `Producto ${id}`,
    productoActivo: true,
    manejaVariantes: false,
  };
}

async function capturar(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un error');
}

describe('calcularDiferencias', function () {
  const actuales = [detalle(1, 2, '9900'), detalle(3, 4, '22000'), detalle(5, 1, '15000')];

  it('separa aumentos, disminuciones, líneas nuevas y quitadas', function () {
    const diferencia = calcularDiferencias(actuales, [
      { varianteId: 1, cantidad: 5, precioEsperado: 9900 },
      { varianteId: 3, cantidad: 1, precioEsperado: 22000 },
      { varianteId: 7, cantidad: 2, precioEsperado: 1000 },
    ]);

    expect(diferencia.ajustes).toEqual([
      { varianteId: 1, cantidad: 3 },
      { varianteId: 3, cantidad: -3 },
      { varianteId: 7, cantidad: 2 },
      { varianteId: 5, cantidad: -1 },
    ]);
    expect(
      diferencia.conservadas.map(function (linea) {
        return linea.varianteId;
      }),
    ).toEqual([1, 3]);
    expect(
      diferencia.nuevas.map(function (linea) {
        return linea.varianteId;
      }),
    ).toEqual([7]);
    expect(diferencia.quitadas).toEqual([5]);
  });

  it('sin cambios de cantidad no produce ajustes', function () {
    const diferencia = calcularDiferencias(actuales, [
      { varianteId: 5, cantidad: 1, precioEsperado: 15000 },
      { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
      { varianteId: 3, cantidad: 4, precioEsperado: 22000 },
    ]);

    expect(diferencia).toEqual({
      ajustes: [],
      conservadas: expect.any(Array) as unknown,
      nuevas: [],
      quitadas: [],
    });
  });
});

describe('esEdicionIdentica', function () {
  const actuales = [detalle(1, 2, '9900'), detalle(3, 1, '22000')];
  const lineas = [
    { varianteId: 3, cantidad: 1, precioEsperado: 22000 },
    { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
  ];

  it('las mismas líneas en otro orden y la misma nota con espacios son idénticas', function () {
    expect(
      esEdicionIdentica(actuales, 'Llamar', { lineas, nota: ' Llamar ', versionEsperada: 'x' }),
    ).toBe(true);
    expect(esEdicionIdentica(actuales, null, { lineas, nota: '  ', versionEsperada: 'x' })).toBe(
      true,
    );
  });

  it('otra nota u otra cantidad no son idénticas', function () {
    expect(esEdicionIdentica(actuales, 'Llamar', { lineas, versionEsperada: 'x' })).toBe(false);
    expect(
      esEdicionIdentica(actuales, null, {
        lineas: [{ varianteId: 1, cantidad: 3, precioEsperado: 9900 }],
        versionEsperada: 'x',
      }),
    ).toBe(false);
  });
});

describe('verificarAcceso', function () {
  const DISTRIBUIDOR_ACTOR: ActorPedido = {
    tipo: 'empleado',
    usuarioId: DISTRIBUIDOR,
    permisos: PERMISOS_ROL_PREDETERMINADO.distribuidor,
  };

  it.each([
    ['un pedido inexistente', null, ACTOR_CLIENTE, NotFoundException],
    ['un pedido de otro cliente', bloqueado({ clienteId: 9 }), ACTOR_CLIENTE, NotFoundException],
    [
      'un empleado sin el permiso sobre todos con un pedido que no creó',
      bloqueado({ creadoPorId: 99 }),
      DISTRIBUIDOR_ACTOR,
      ForbiddenException,
    ],
    [
      'un desarrollador con un pedido que no creó',
      bloqueado({ creadoPorId: 99 }),
      { tipo: 'empleado', usuarioId: 2, permisos: PERMISOS_DESARROLLADOR },
      ForbiddenException,
    ],
  ] as const)('rechaza %s', function (_caso, fila, actor, Excepcion) {
    expect(function () {
      verificarAcceso(fila, actor, 'pedidos.gestionar_todos');
    }).toThrow(Excepcion);
  });

  it('quien lo creó y quien tiene el permiso sobre todos pueden', function () {
    const ajeno = bloqueado({ creadoPorId: 99 });
    expect(verificarAcceso(bloqueado(), DISTRIBUIDOR_ACTOR, 'pedidos.gestionar_todos')).toEqual(
      bloqueado(),
    );
    for (const rol of ['encargada', 'dueno'] as const) {
      expect(
        verificarAcceso(
          ajeno,
          {
            tipo: 'empleado',
            usuarioId: 2,
            permisos: PERMISOS_ROL_PREDETERMINADO[rol],
          },
          'pedidos.gestionar_todos',
        ),
      ).toBe(ajeno);
    }
    expect(verificarAcceso(bloqueado(), ACTOR_CLIENTE, 'pedidos.gestionar_todos')).toEqual(
      bloqueado(),
    );
  });

  it('el permiso que se exige es el de la operación: ver todos no basta para editar', function () {
    const ajeno = bloqueado({ creadoPorId: 99 });
    const soloVer: ActorPedido = {
      tipo: 'empleado',
      usuarioId: 7,
      permisos: ['pedidos.ver_todos', 'pedidos.gestionar_propios'],
    };

    expect(verificarAcceso(ajeno, soloVer, 'pedidos.ver_todos')).toBe(ajeno);
    expect(function () {
      verificarAcceso(ajeno, soloVer, 'pedidos.gestionar_todos');
    }).toThrow(ForbiddenException);
  });

  it('el 404 del cliente usa el mensaje de pedido inexistente y el 403 el de pedido ajeno', function () {
    expect(function () {
      verificarAcceso(bloqueado({ clienteId: 9 }), ACTOR_CLIENTE, 'pedidos.gestionar_todos');
    }).toThrow(MENSAJE_PEDIDO_INEXISTENTE);
    expect(function () {
      verificarAcceso(
        bloqueado({ creadoPorId: 99 }),
        DISTRIBUIDOR_ACTOR,
        'pedidos.gestionar_todos',
      );
    }).toThrow(MENSAJE_PEDIDO_AJENO);
  });
});

describe('VentasService: edición y cancelación', function () {
  const avisos = { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() };
  let servicio: VentasService;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    bloquearPedido: jest.fn<Promise<PedidoBloqueado | null>, [Transaccion, number]>(),
    buscarPedidoGestion: jest.fn<Promise<PedidoGestion | null>, [unknown, Transaccion?]>(),
    aplicarEdicion: jest.fn<Promise<PedidoGestion>, [Transaccion, number, CambiosEdicion]>(),
    cancelarPedido: jest.fn<Promise<PedidoGestion>, [Transaccion, number, DatosCancelacion]>(),
    buscarPreciosVigentes: jest.fn<Promise<PrecioProducto[]>, [Transaccion, number[], Date]>(),
    buscarDescuentos: jest.fn<Promise<DescuentoProducto[]>, [Transaccion, number[]]>(),
    buscarCatalogoMayorista: jest.fn<Promise<CatalogoMayorista | null>, [Transaccion]>(),
    buscarClienteDeUsuario: jest.fn<Promise<{ id: number; activo: boolean } | null>, [number]>(),
  };
  const reservas = {
    ajustar: jest.fn<Promise<VarianteBloqueada[]>, [Transaccion, unknown[]]>(),
    liberar: jest.fn<Promise<void>, [Transaccion, unknown[]]>(),
  };

  function editar(solicitud: Partial<SolicitudEditarPedido>, actor: ActorPedido = ACTOR_CLIENTE) {
    return servicio.editarPedido(
      3,
      {
        lineas: [
          { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
          { varianteId: 3, cantidad: 1, precioEsperado: 22000 },
        ],
        nota: 'Llamar antes',
        versionEsperada: VERSION.toISOString(),
        ...solicitud,
      },
      actor,
      function (fila) {
        return fila;
      },
    );
  }

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarDescuentos.mockResolvedValue([]);
    avisos.pedidoCambiado.mockReset();
    Object.values(reservas).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    repositorio.bloquearPedido.mockResolvedValue(bloqueado());
    repositorio.buscarPedidoGestion.mockResolvedValue(pedido());
    repositorio.aplicarEdicion.mockResolvedValue(pedido());
    repositorio.cancelarPedido.mockResolvedValue(pedido({ estado: 'cancelado' }));
    repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 1, activo: true });
    reservas.ajustar.mockResolvedValue([]);
    reservas.liberar.mockResolvedValue(undefined);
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

  describe('editar un pedido mayorista', function () {
    function catalogo(compraMinima: string): CatalogoMayorista {
      return {
        empresaId: 1,
        activo: false,
        codigo: 'a'.repeat(32),
        descuentoPorcentaje: new Prisma.Decimal('50'),
        compraMinima: new Prisma.Decimal(compraMinima),
        creadoEn: VERSION,
        actualizadoEn: VERSION,
      };
    }

    beforeEach(function () {
      repositorio.buscarPedidoGestion.mockResolvedValue(pedido({ mayorista: true }));
      repositorio.buscarCatalogoMayorista.mockResolvedValue(catalogo('30000'));
    });

    it('cobra las líneas nuevas con las condiciones mayoristas actuales', async function () {
      reservas.ajustar.mockResolvedValue([variante(7, 70, '100')]);
      repositorio.buscarPreciosVigentes.mockResolvedValue([
        { productoId: 70, precio: new Prisma.Decimal('1000'), vigenteDesde: new Date(0) },
      ]);

      await editar({
        lineas: [
          { varianteId: 1, cantidad: 4, precioEsperado: 9900 },
          { varianteId: 7, cantidad: 1, precioEsperado: 500 },
        ],
      });

      expect(repositorio.aplicarEdicion.mock.calls[0][2].total.toString()).toBe('40100');
    });

    it('el cliente no puede bajar del mínimo, pero la bodega sí', async function () {
      const solicitud = { lineas: [{ varianteId: 1, cantidad: 1, precioEsperado: 9900 }] };

      expect(await capturar(editar(solicitud))).toBeInstanceOf(BadRequestException);
      expect(repositorio.aplicarEdicion).not.toHaveBeenCalled();

      await editar(solicitud, {
        tipo: 'empleado',
        usuarioId: DISTRIBUIDOR,
        permisos: ['pedidos.gestionar_todos'],
      });
      expect(repositorio.aplicarEdicion).toHaveBeenCalledTimes(1);
    });
  });

  describe('editar', function () {
    it('bloquea el pedido, ajusta solo las diferencias y conserva el precio copiado', async function () {
      reservas.ajustar.mockResolvedValue([variante(7, 70, '640.5')]);
      repositorio.buscarPreciosVigentes.mockResolvedValue([
        { productoId: 70, precio: new Prisma.Decimal('1000.5'), vigenteDesde: new Date(0) },
      ]);

      await editar({
        lineas: [
          { varianteId: 1, cantidad: 5, precioEsperado: 9900 },
          { varianteId: 7, cantidad: 2, precioEsperado: 1000.5 },
        ],
        nota: '  Otra nota ',
      });

      expect(repositorio.bloquearPedido).toHaveBeenCalledWith(TX, 3);
      expect(reservas.ajustar).toHaveBeenCalledWith(TX, [
        { varianteId: 1, cantidad: 3 },
        { varianteId: 7, cantidad: 2 },
        { varianteId: 3, cantidad: -1 },
      ]);
      const cambios = repositorio.aplicarEdicion.mock.calls[0][2];
      expect(cambios.actualizar).toEqual([{ varianteId: 1, cantidad: 5 }]);
      expect(cambios.borrar).toEqual([3]);
      expect(
        cambios.crear.map(function (nueva) {
          return [
            nueva.varianteId,
            nueva.cantidad,
            nueva.precioUnitario.toString(),
            nueva.costoUnitario.toString(),
          ];
        }),
      ).toEqual([[7, 2, '1000.5', '640.5']]);
      expect(cambios.total.toString()).toBe(String(5 * 9900 + 2 * 1000.5));
      expect(cambios.nota).toBe('Otra nota');
    });

    it('una línea existente debe esperar su precio copiado aunque el vigente sea otro', async function () {
      const error = await capturar(
        editar({
          lineas: [
            { varianteId: 1, cantidad: 3, precioEsperado: 10500 },
            { varianteId: 3, cantidad: 1, precioEsperado: 22000 },
          ],
        }),
      );

      expect(error).toBeInstanceOf(PrecioCambiadoException);
      expect((error as PrecioCambiadoException).getResponse()).toEqual({
        statusCode: 409,
        message: MENSAJE_PRECIO_CAMBIADO,
        error: 'Conflict',
        lineas: [
          { varianteId: 1, nombre: 'Producto 1', precioEsperado: 10500, precioActual: 9900 },
        ],
      });
      expect(repositorio.aplicarEdicion).not.toHaveBeenCalled();
    });

    it('una línea nueva con precio distinto al vigente responde 409 de precio', async function () {
      reservas.ajustar.mockResolvedValue([variante(7, 70, '640')]);
      repositorio.buscarPreciosVigentes.mockResolvedValue([
        { productoId: 70, precio: new Prisma.Decimal('1200'), vigenteDesde: new Date(0) },
      ]);

      const error = await capturar(
        editar({
          lineas: [
            { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
            { varianteId: 3, cantidad: 1, precioEsperado: 22000 },
            { varianteId: 7, cantidad: 1, precioEsperado: 1000 },
          ],
        }),
      );

      expect((error as PrecioCambiadoException).lineas).toEqual([
        { varianteId: 7, nombre: 'Producto 7', precioEsperado: 1000, precioActual: 1200 },
      ]);
    });

    it('con otra versión responde 409 con el pedido actual', async function () {
      const error = await capturar(
        editar({
          lineas: [{ varianteId: 1, cantidad: 9, precioEsperado: 9900 }],
          versionEsperada: '2026-10-14T14:00:00.000Z',
        }),
      );

      expect(error).toBeInstanceOf(VersionCambiadaException);
      expect((error as VersionCambiadaException<PedidoGestion>).pedido.id).toBe(30);
      expect(reservas.ajustar).not.toHaveBeenCalled();
    });

    it('una edición idéntica responde el pedido actual aunque la versión sea otra', async function () {
      const resultado = await editar({ versionEsperada: '2026-10-14T14:00:00.000Z' });

      expect(resultado).toEqual(pedido());
      expect(reservas.ajustar).not.toHaveBeenCalled();
      expect(repositorio.aplicarEdicion).not.toHaveBeenCalled();
    });

    it.each([
      ['cancelado', MENSAJE_PEDIDO_CANCELADO],
      ['facturado', MENSAJE_PEDIDO_NO_EDITABLE],
      ['empacado', MENSAJE_PEDIDO_NO_EDITABLE],
    ] as const)('un pedido %s responde 409', async function (estado, mensaje) {
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ estado }));

      await expect(editar({})).rejects.toThrow(new ConflictException(mensaje));
    });

    it('rechaza variantes repetidas antes de abrir la transacción', async function () {
      await expect(
        editar({
          lineas: [
            { varianteId: 1, cantidad: 1, precioEsperado: 9900 },
            { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
          ],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repositorio.enTransaccion).not.toHaveBeenCalled();
    });

    it('el distribuidor no puede editar un pedido que no creó', async function () {
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ creadoPorId: 99 }));

      await expect(
        editar(
          {},
          {
            tipo: 'empleado',
            usuarioId: DISTRIBUIDOR,
            permisos: PERMISOS_ROL_PREDETERMINADO.distribuidor,
          },
        ),
      ).rejects.toThrow(new ForbiddenException(MENSAJE_PEDIDO_AJENO));
    });
  });

  describe('cancelar', function () {
    function cancelar(motivo: string | undefined, actor: ActorPedido = ACTOR_CLIENTE) {
      return servicio.cancelarPedido(
        3,
        { motivo, versionEsperada: VERSION.toISOString() },
        actor,
        function (fila) {
          return fila;
        },
      );
    }

    it.each([undefined, '', '  ', 'no'])(
      'un empleado sin motivo válido (%j) recibe 400 sin abrir la transacción',
      async function (motivo) {
        await expect(
          cancelar(motivo, {
            tipo: 'empleado',
            usuarioId: 2,
            permisos: PERMISOS_ROL_PREDETERMINADO.encargada,
          }),
        ).rejects.toThrow(new BadRequestException(MENSAJE_MOTIVO_OBLIGATORIO));
        expect(repositorio.enTransaccion).not.toHaveBeenCalled();
      },
    );

    it('el cliente cancela sin motivo: libera toda la reserva y guarda quién y cuándo', async function () {
      await cancelar(undefined);

      expect(reservas.liberar).toHaveBeenCalledWith(TX, pedido().detalles);
      const [, id, datos] = repositorio.cancelarPedido.mock.calls[0];
      expect(id).toBe(30);
      expect(datos).toMatchObject({ motivo: null, canceladoPorId: CLIENTE_USUARIO });
      expect(datos.fecha).toBeInstanceOf(Date);
    });

    it('la encargada cancela con motivo recortado', async function () {
      await cancelar('  Cliente desistió ', {
        tipo: 'empleado',
        usuarioId: 2,
        permisos: PERMISOS_ROL_PREDETERMINADO.encargada,
      });

      expect(repositorio.cancelarPedido.mock.calls[0][2]).toMatchObject({
        motivo: 'Cliente desistió',
        canceladoPorId: 2,
      });
    });

    it('cancelar dos veces responde el pedido sin liberar de nuevo', async function () {
      const cancelado = pedido({ estado: 'cancelado' });
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'cancelado' }));
      repositorio.buscarPedidoGestion.mockResolvedValue(cancelado);

      expect(await cancelar(undefined)).toBe(cancelado);
      expect(reservas.liberar).not.toHaveBeenCalled();
      expect(repositorio.cancelarPedido).not.toHaveBeenCalled();
    });

    it('un pedido facturado responde 409 con el mensaje de HU-17', async function () {
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'facturado' }));

      await expect(cancelar(undefined)).rejects.toThrow(
        new ConflictException(MENSAJE_FACTURADO_NO_CANCELABLE),
      );
      expect(reservas.liberar).not.toHaveBeenCalled();
    });

    it('con otra versión responde 409 y no libera', async function () {
      repositorio.buscarPedidoGestion.mockResolvedValue(
        pedido({ actualizadoEn: new Date('2026-10-14T16:00:00.000Z') }),
      );

      await expect(cancelar(undefined)).rejects.toBeInstanceOf(VersionCambiadaException);
      expect(reservas.liberar).not.toHaveBeenCalled();
      expect(avisos.pedidoCambiado).not.toHaveBeenCalled();
    });

    it('al cancelar avisa el cambio de estado después de la transacción, con el creador del pedido', async function () {
      const cancelado = pedido({ estado: 'cancelado' });
      repositorio.cancelarPedido.mockResolvedValue(cancelado);

      await cancelar(undefined);

      expect(avisos.pedidoCambiado).toHaveBeenCalledTimes(1);
      expect(avisos.pedidoCambiado).toHaveBeenCalledWith(cancelado);
      expect(repositorio.enTransaccion.mock.invocationCallOrder[0]).toBeLessThan(
        avisos.pedidoCambiado.mock.invocationCallOrder[0],
      );
    });

    it('cancelar un pedido ya cancelado o facturado no avisa', async function () {
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'cancelado' }));
      repositorio.buscarPedidoGestion.mockResolvedValue(pedido({ estado: 'cancelado' }));
      await cancelar(undefined);
      repositorio.bloquearPedido.mockResolvedValue(bloqueado({ estado: 'facturado' }));
      await expect(cancelar(undefined)).rejects.toBeInstanceOf(ConflictException);

      expect(avisos.pedidoCambiado).not.toHaveBeenCalled();
    });
  });
});
