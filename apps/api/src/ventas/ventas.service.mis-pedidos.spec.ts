import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  VentasRepository,
  type ConsultaMisPedidos,
  type PedidoConFactura,
  type PedidoResumido,
  type UnidadesPedido,
} from './ventas.repository';
import {
  MENSAJE_PEDIDO_INEXISTENTE,
  MENSAJE_SIN_CLIENTE,
  POR_PAGINA_MIS_PEDIDOS,
  VentasService,
} from './ventas.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';

const FECHA = new Date('2026-10-13T15:00:00.000Z');
const PATRON_PROHIBIDO = /costo|creadoPor|clienteId|claveIdempotencia/i;

function resumido(id: number, detalles: number): PedidoResumido {
  return {
    id,
    numero: 100 + id,
    creadoEn: new Date(FECHA.getTime() - id * 60_000),
    estado: 'pendiente',
    total: new Prisma.Decimal('19800.5'),
    _count: { detalles },
  };
}

function pedidoConFactura(cambios: Partial<PedidoConFactura> = {}): PedidoConFactura {
  return {
    id: 7,
    empresaId: 1,
    numero: 107,
    clienteId: 3,
    distribuidorId: null,
    empacadorId: null,
    creadoPorId: 5,
    estado: 'pendiente',
    total: new Prisma.Decimal('51700'),
    fechaEmpaque: null,
    fechaEntrega: null,
    nota: 'Llamar antes',
    claveIdempotencia: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
    origen: 'persona',
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    mayorista: false,
    motivoCancelacion: null,
    canceladoPorId: null,
    fechaCancelacion: null,
    cliente: { usuarioId: 5 },
    factura: null,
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
      {
        varianteId: 8,
        cantidad: 1,
        precioUnitario: new Prisma.Decimal('22000'),
        variante: {
          nombre: 'Azul',
          producto: { codigo: 'P-007', nombre: 'Toalla de baño', manejaVariantes: true },
        },
      },
    ],
    ...cambios,
  };
}

const FACTURA = {
  numero: 12,
  fecha: new Date('2026-10-14T10:00:00.000Z'),
  formaPago: 'financiado' as const,
  fechaVencimiento: new Date('2026-11-13T05:00:00.000Z'),
  total: new Prisma.Decimal('51700'),
  saldo: new Prisma.Decimal('20000.5'),
  estado: 'pendiente' as const,
  periodicidadCuotas: null,
  numeroCuotas: null,
  fechaInicioCuotas: null,
  cuotas: [],
  pagos: [],
  pedido: { detalles: [] },
};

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

describe('VentasService: mis pedidos', function () {
  let servicio: VentasService;
  const repositorio = {
    buscarClienteDeUsuario: jest.fn<Promise<{ id: number; activo: boolean } | null>, [number]>(),
    listarPedidosCliente: jest.fn<Promise<[PedidoResumido[], number]>, [ConsultaMisPedidos]>(),
    sumarUnidades: jest.fn<Promise<UnidadesPedido[]>, [number[]]>(),
    buscarPedidoCliente: jest.fn<Promise<PedidoConFactura | null>, [number, number]>(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 3, activo: true });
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

  describe('listarMisPedidos', function () {
    it('usa página 1 y 20 por página por defecto y filtra por el cliente del usuario', async function () {
      repositorio.listarPedidosCliente.mockResolvedValue([[], 0]);

      const resultado = await servicio.listarMisPedidos({}, 5);

      expect(repositorio.buscarClienteDeUsuario).toHaveBeenCalledWith(5);
      expect(repositorio.listarPedidosCliente).toHaveBeenCalledWith({
        clienteId: 3,
        estado: undefined,
        saltar: 0,
        tomar: POR_PAGINA_MIS_PEDIDOS,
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

    it('calcula el desplazamiento, el total de páginas y pasa el estado', async function () {
      repositorio.listarPedidosCliente.mockResolvedValue([[resumido(11, 1)], 11]);
      repositorio.sumarUnidades.mockResolvedValue([{ pedidoId: 11, unidades: 4 }]);

      const resultado = await servicio.listarMisPedidos(
        { estado: 'cancelado', pagina: 3, porPagina: 5 },
        5,
      );

      expect(repositorio.listarPedidosCliente).toHaveBeenCalledWith({
        clienteId: 3,
        estado: 'cancelado',
        saltar: 10,
        tomar: 5,
      });
      expect(resultado).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
    });

    it('suma unidades con una sola consulta agrupada y cuenta las líneas de cada pedido', async function () {
      repositorio.listarPedidosCliente.mockResolvedValue([
        [resumido(1, 2), resumido(2, 1), resumido(3, 3)],
        3,
      ]);
      repositorio.sumarUnidades.mockResolvedValue([
        { pedidoId: 3, unidades: 9 },
        { pedidoId: 1, unidades: 5 },
        { pedidoId: 2, unidades: 1 },
      ]);

      const resultado = await servicio.listarMisPedidos({}, 5);

      expect(repositorio.sumarUnidades).toHaveBeenCalledTimes(1);
      expect(repositorio.sumarUnidades).toHaveBeenCalledWith([1, 2, 3]);
      expect(resultado.pedidos).toEqual([
        {
          numero: 101,
          fecha: new Date(FECHA.getTime() - 60_000).toISOString(),
          estado: 'pendiente',
          total: 19800.5,
          unidades: 5,
          lineas: 2,
        },
        expect.objectContaining({ numero: 102, unidades: 1, lineas: 1 }),
        expect.objectContaining({ numero: 103, unidades: 9, lineas: 3 }),
      ]);
      expect(clavesProhibidas(resultado)).toEqual([]);
      expect(resultado.pedidos[0]).not.toHaveProperty('id');
    });

    it('con el perfil inactivo sigue listando el historial de ese perfil (D158)', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 3, activo: false });
      repositorio.listarPedidosCliente.mockResolvedValue([[], 0]);

      await servicio.listarMisPedidos({}, 5);

      expect(repositorio.listarPedidosCliente).toHaveBeenCalledWith(
        expect.objectContaining({ clienteId: 3 }),
      );
    });

    it('sin registro de cliente responde 403 con el mensaje de la creación', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue(null);

      await expect(servicio.listarMisPedidos({}, 5)).rejects.toThrow(
        new ForbiddenException(MENSAJE_SIN_CLIENTE),
      );
      expect(repositorio.listarPedidosCliente).not.toHaveBeenCalled();
    });
  });

  describe('obtenerMiPedido', function () {
    it('busca por número dentro del cliente y arma el detalle con el precio copiado, sin costos', async function () {
      repositorio.buscarPedidoCliente.mockResolvedValue(pedidoConFactura());

      const detalle = await servicio.obtenerMiPedido(107, 5);

      expect(repositorio.buscarPedidoCliente).toHaveBeenCalledWith(107, 3);
      expect(detalle).toEqual({
        id: 7,
        numero: 107,
        estado: 'pendiente',
        fecha: FECHA.toISOString(),
        nota: 'Llamar antes',
        mayorista: false,
        total: 51700,
        lineas: [
          {
            varianteId: 1,
            codigo: 'P-001',
            nombre: 'Escoba plástica',
            variante: null,
            cantidad: 3,
            precioUnitario: 9900,
            subtotal: 29700,
          },
          {
            varianteId: 8,
            codigo: 'P-007',
            nombre: 'Toalla de baño',
            variante: 'Azul',
            cantidad: 1,
            precioUnitario: 22000,
            subtotal: 22000,
          },
        ],
        factura: null,
        planCuotas: null,
        fechaEntrega: null,
        version: FECHA.toISOString(),
        cancelacion: null,
      });
      expect(clavesProhibidas(detalle)).toEqual([]);
    });

    it('incluye la factura vigente y la fecha de entrega', async function () {
      const entrega = new Date('2026-10-15T20:00:00.000Z');
      repositorio.buscarPedidoCliente.mockResolvedValue(
        pedidoConFactura({ estado: 'entregado', fechaEntrega: entrega, factura: FACTURA }),
      );

      const detalle = await servicio.obtenerMiPedido(107, 5);

      expect(detalle.factura).toEqual({
        numero: 12,
        fecha: '2026-10-14T10:00:00.000Z',
        formaPago: 'financiado',
        plazoDias: 30,
        fechaVencimiento: '2026-11-13T05:00:00.000Z',
        total: 51700,
        saldo: 20000.5,
        estado: 'pendiente',
      });
      expect(detalle.fechaEntrega).toBe(entrega.toISOString());
    });

    it('una factura de contado tiene fecha de vencimiento nula', async function () {
      repositorio.buscarPedidoCliente.mockResolvedValue(
        pedidoConFactura({ factura: { ...FACTURA, formaPago: 'contado', fechaVencimiento: null } }),
      );

      const detalle = await servicio.obtenerMiPedido(107, 5);

      expect(detalle.factura).toMatchObject({ formaPago: 'contado', fechaVencimiento: null });
    });

    it('una factura anulada no se muestra', async function () {
      repositorio.buscarPedidoCliente.mockResolvedValue(
        pedidoConFactura({ estado: 'cancelado', factura: { ...FACTURA, estado: 'anulada' } }),
      );

      const detalle = await servicio.obtenerMiPedido(107, 5);

      expect(detalle.factura).toBeNull();
    });

    it('un pedido inexistente o de otro cliente responde 404 "El pedido no existe"', async function () {
      repositorio.buscarPedidoCliente.mockResolvedValue(null);

      await expect(servicio.obtenerMiPedido(999, 5)).rejects.toThrow(
        new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE),
      );
    });

    it('con el perfil inactivo sigue mostrando el pedido de ese perfil (D158)', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue({ id: 3, activo: false });
      repositorio.buscarPedidoCliente.mockResolvedValue(pedidoConFactura({}));

      const detalle = await servicio.obtenerMiPedido(107, 5);

      expect(repositorio.buscarPedidoCliente).toHaveBeenCalledWith(107, 3);
      expect(detalle.numero).toBe(107);
    });

    it('sin registro de cliente responde 403 sin buscar el pedido', async function () {
      repositorio.buscarClienteDeUsuario.mockResolvedValue(null);

      await expect(servicio.obtenerMiPedido(107, 5)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repositorio.buscarPedidoCliente).not.toHaveBeenCalled();
    });
  });
});
