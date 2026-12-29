import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { Prisma } from '../generated/prisma/client';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type ConsultaPedidosEmpleado,
  type PedidoResumidoEmpleado,
  type UnidadesPedido,
} from './ventas.repository';
import { POR_PAGINA_PEDIDOS, VentasService } from './ventas.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';

const FECHA = new Date('2026-10-13T15:00:00.000Z');
const PATRON_PROHIBIDO = /costo|telefono|direccion|creadoPor|clienteId|claveIdempotencia|nota/i;
const VER_TODOS = ['pedidos.ver_todos'];
const VER_PROPIOS = ['pedidos.ver_propios'];

function resumido(id: number, detalles: number): PedidoResumidoEmpleado {
  return {
    id,
    numero: 100 + id,
    creadoEn: new Date(FECHA.getTime() - id * 60_000),
    estado: 'facturado',
    total: new Prisma.Decimal('19800.5'),
    mayorista: false,
    _count: { detalles },
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
  };
}

function clavesProhibidas(valor: unknown): string[] {
  const encontradas: string[] = [];
  function recorrer(actual: unknown) {
    if (Array.isArray(actual)) {
      actual.forEach(recorrer);
      return;
    }
    if (actual !== null && typeof actual === 'object') {
      for (const [clave, interno] of Object.entries(actual)) {
        if (PATRON_PROHIBIDO.test(clave)) {
          encontradas.push(clave);
        }
        recorrer(interno);
      }
    }
  }
  recorrer(valor);
  return encontradas;
}

describe('VentasService: listar pedidos del personal', function () {
  let servicio: VentasService;
  const repositorio = {
    listarPedidosEmpleado: jest.fn<
      Promise<[PedidoResumidoEmpleado[], number]>,
      [ConsultaPedidosEmpleado]
    >(),
    sumarUnidades: jest.fn<Promise<UnidadesPedido[]>, [number[]]>(),
    contarPendientes: jest.fn<Promise<number>, [number | null]>(),
  };

  beforeEach(async function () {
    repositorio.listarPedidosEmpleado.mockReset();
    repositorio.sumarUnidades.mockReset();
    repositorio.contarPendientes.mockReset();
    repositorio.listarPedidosEmpleado.mockResolvedValue([[], 0]);
    const modulo = await Test.createTestingModule({
      providers: [
        VentasService,
        {
          provide: AvisosPedidosService,
          useValue: { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() },
        },
        { provide: VentasRepository, useValue: repositorio },
        { provide: ReservasService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(VentasService);
  });

  it('usa página 1 y 20 por página por defecto, sin filtros ni consulta de unidades', async function () {
    const resultado = await servicio.listarPedidosEmpleado({}, 9, VER_TODOS);

    expect(repositorio.listarPedidosEmpleado).toHaveBeenCalledWith({
      estado: undefined,
      clienteId: undefined,
      creadoPorId: undefined,
      fecha: {},
      saltar: 0,
      tomar: POR_PAGINA_PEDIDOS,
    });
    expect(resultado).toEqual({
      pedidos: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    expect(repositorio.sumarUnidades).not.toHaveBeenCalled();
  });

  it('pasa estado y cliente, interpreta las fechas en Bogotá y calcula la paginación', async function () {
    repositorio.listarPedidosEmpleado.mockResolvedValue([[], 11]);

    const resultado = await servicio.listarPedidosEmpleado(
      {
        estado: 'cancelado',
        clienteId: 4,
        desde: '2026-10-06',
        hasta: '2026-10-08',
        pagina: 3,
        porPagina: 5,
      },
      9,
      VER_TODOS,
    );

    expect(repositorio.listarPedidosEmpleado).toHaveBeenCalledWith({
      estado: 'cancelado',
      clienteId: 4,
      creadoPorId: undefined,
      fecha: {
        gte: new Date('2026-10-06T05:00:00.000Z'),
        lt: new Date('2026-10-09T05:00:00.000Z'),
      },
      saltar: 10,
      tomar: 5,
    });
    expect(resultado).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
  });

  it('acepta solo desde o solo hasta como límites abiertos', async function () {
    await servicio.listarPedidosEmpleado({ desde: '2026-10-06' }, 9, VER_TODOS);
    await servicio.listarPedidosEmpleado({ hasta: '2026-10-06' }, 9, VER_TODOS);

    expect(repositorio.listarPedidosEmpleado.mock.calls[0][0].fecha).toEqual({
      gte: new Date('2026-10-06T05:00:00.000Z'),
    });
    expect(repositorio.listarPedidosEmpleado.mock.calls[1][0].fecha).toEqual({
      lt: new Date('2026-10-07T05:00:00.000Z'),
    });
  });

  it('rechaza un rango invertido sin consultar', async function () {
    await expect(
      servicio.listarPedidosEmpleado({ desde: '2026-10-07', hasta: '2026-10-06' }, 9, VER_TODOS),
    ).rejects.toThrow(BadRequestException);
    expect(repositorio.listarPedidosEmpleado).not.toHaveBeenCalled();
  });

  it('con pedidos.ver_propios limita el listado a los pedidos que creó el usuario', async function () {
    await servicio.listarPedidosEmpleado({ clienteId: 4 }, 9, VER_PROPIOS);

    expect(repositorio.listarPedidosEmpleado).toHaveBeenCalledWith(
      expect.objectContaining({ clienteId: 4, creadoPorId: 9 }),
    );
  });

  it('con ambos permisos prevalece pedidos.ver_todos', async function () {
    await servicio.listarPedidosEmpleado({}, 9, [...VER_PROPIOS, ...VER_TODOS]);

    expect(repositorio.listarPedidosEmpleado).toHaveBeenCalledWith(
      expect.objectContaining({ creadoPorId: undefined }),
    );
  });

  it.each([
    ['encargada', undefined],
    ['dueno', undefined],
    ['distribuidor', 9],
  ] as const)('el rol %s por defecto filtra por creador %s', async function (rol, creador) {
    await servicio.listarPedidosEmpleado({}, 9, PERMISOS_ROL_PREDETERMINADO[rol]);

    expect(repositorio.listarPedidosEmpleado).toHaveBeenCalledWith(
      expect.objectContaining({ creadoPorId: creador }),
    );
  });

  it('resume cada pedido con cliente, unidades y líneas en una sola consulta agrupada', async function () {
    repositorio.listarPedidosEmpleado.mockResolvedValue([[resumido(1, 2), resumido(2, 1)], 2]);
    repositorio.sumarUnidades.mockResolvedValue([
      { pedidoId: 2, unidades: 1 },
      { pedidoId: 1, unidades: 5 },
    ]);

    const resultado = await servicio.listarPedidosEmpleado({}, 9, VER_TODOS);

    expect(repositorio.sumarUnidades).toHaveBeenCalledTimes(1);
    expect(repositorio.sumarUnidades).toHaveBeenCalledWith([1, 2]);
    expect(resultado.pedidos).toEqual([
      {
        numero: 101,
        fecha: new Date(FECHA.getTime() - 60_000).toISOString(),
        estado: 'facturado',
        total: 19800.5,
        unidades: 5,
        lineas: 2,
        mayorista: false,
        cliente: { id: 4, nombre: 'Tienda La Esquina' },
      },
      expect.objectContaining({ numero: 102, unidades: 1, lineas: 1 }),
    ]);
  });

  it('usa cero unidades si un pedido no tiene detalles agrupados', async function () {
    repositorio.listarPedidosEmpleado.mockResolvedValue([[resumido(3, 0)], 1]);
    repositorio.sumarUnidades.mockResolvedValue([]);

    const resultado = await servicio.listarPedidosEmpleado({}, 9, VER_TODOS);

    expect(resultado.pedidos[0]).toMatchObject({ unidades: 0, lineas: 0 });
  });

  it('no expone costos, datos de contacto ni campos internos', async function () {
    const fila = resumido(1, 1);
    const conExtras = {
      ...fila,
      cliente: { ...fila.cliente, telefono: '3001234567', direccion: 'Calle 1' },
      creadoPorId: 9,
      clienteId: 4,
    };
    repositorio.listarPedidosEmpleado.mockResolvedValue([[conExtras], 1]);
    repositorio.sumarUnidades.mockResolvedValue([{ pedidoId: 1, unidades: 2 }]);

    const resultado = await servicio.listarPedidosEmpleado({}, 9, VER_TODOS);

    expect(clavesProhibidas(resultado)).toEqual([]);
    expect(Object.keys(resultado.pedidos[0]).sort()).toEqual([
      'cliente',
      'estado',
      'fecha',
      'lineas',
      'mayorista',
      'numero',
      'total',
      'unidades',
    ]);
  });

  describe('resumen de pendientes', function () {
    it('con pedidos.ver_todos cuenta todos los pendientes', async function () {
      repositorio.contarPendientes.mockResolvedValue(12);

      await expect(
        servicio.resumenPedidosEmpleado(2, PERMISOS_ROL_PREDETERMINADO.encargada),
      ).resolves.toEqual({ pendientes: 12 });
      expect(repositorio.contarPendientes).toHaveBeenCalledWith(null);
    });

    it('con solo pedidos.ver_propios cuenta únicamente los que creó', async function () {
      repositorio.contarPendientes.mockResolvedValue(3);

      await expect(
        servicio.resumenPedidosEmpleado(7, PERMISOS_ROL_PREDETERMINADO.distribuidor),
      ).resolves.toEqual({ pendientes: 3 });
      expect(repositorio.contarPendientes).toHaveBeenCalledWith(7);
    });
  });
});
