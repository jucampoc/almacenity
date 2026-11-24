import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../generated/prisma/client';
import { VentasRepository } from '../ventas.repository';
import {
  FacturasRepository,
  type FacturaDetallada,
  type FacturaListada,
} from './facturas.repository';
import {
  FacturasService,
  MAXIMO_CLIENTES_FILTRO,
  MENSAJE_FACTURA_INEXISTENTE,
  POR_PAGINA_FACTURAS,
} from './facturas.service';
import { AvisosPedidosService } from '../avisos/avisos-pedidos.service';

const FECHA = new Date('2026-10-14T15:00:00.000Z');
const VENCIMIENTO = new Date('2026-11-14T04:59:59.999Z');

function crearFila(): FacturaListada {
  return {
    id: 1,
    empresaId: 1,
    numero: 8,
    pedidoId: 30,
    fecha: FECHA,
    formaPago: 'financiado',
    fechaVencimiento: VENCIMIENTO,
    periodicidadCuotas: null,
    numeroCuotas: null,
    fechaInicioCuotas: null,
    total: new Prisma.Decimal('61800'),
    saldo: new Prisma.Decimal('50000.5'),
    estado: 'pendiente',
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    pedido: {
      numero: 3,
      cliente: { id: 2, nombre: 'Tienda La Esquina' },
    },
  };
}

describe('FacturasService.listar', function () {
  let servicio: FacturasService;
  const repositorio = {
    listar: jest.fn(),
    buscarClientesPorNombre: jest.fn(),
    buscarDetalle: jest.fn(),
  };

  beforeEach(async function () {
    repositorio.listar.mockReset();
    repositorio.buscarClientesPorNombre.mockReset();
    repositorio.buscarDetalle.mockReset();
    repositorio.buscarClientesPorNombre.mockResolvedValue([]);
    repositorio.listar.mockResolvedValue([[], 0]);
    const modulo = await Test.createTestingModule({
      providers: [
        FacturasService,
        {
          provide: AvisosPedidosService,
          useValue: { pedidoCreado: jest.fn(), pedidoCambiado: jest.fn() },
        },
        { provide: FacturasRepository, useValue: repositorio },
        { provide: VentasRepository, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(FacturasService);
  });

  it('usa la página 1 y el tamaño por defecto, sin filtros', async function () {
    await expect(servicio.listar({})).resolves.toEqual({
      facturas: [],
      total: 0,
      pagina: 1,
      porPagina: POR_PAGINA_FACTURAS,
      totalPaginas: 0,
    });
    expect(repositorio.listar).toHaveBeenCalledWith({
      estado: undefined,
      clienteId: undefined,
      fecha: {},
      saltar: 0,
      tomar: 20,
    });
  });

  it('pasa los filtros, interpreta las fechas en Bogotá y calcula la paginación', async function () {
    repositorio.listar.mockResolvedValue([[], 11]);

    const pagina = await servicio.listar({
      estado: 'anulada',
      clienteId: 4,
      desde: '2026-10-06',
      hasta: '2026-10-06',
      pagina: 3,
      porPagina: 5,
    });

    expect(repositorio.listar).toHaveBeenCalledWith({
      estado: 'anulada',
      clienteId: 4,
      fecha: {
        gte: new Date('2026-10-06T05:00:00.000Z'),
        lt: new Date('2026-10-07T05:00:00.000Z'),
      },
      saltar: 10,
      tomar: 5,
    });
    expect(pagina).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
  });

  it('rechaza un rango invertido sin consultar', async function () {
    await expect(servicio.listar({ desde: '2026-10-07', hasta: '2026-10-06' })).rejects.toThrow(
      BadRequestException,
    );
    expect(repositorio.listar).not.toHaveBeenCalled();
  });

  it('mapea el resumen con montos numéricos y solo el id y nombre del cliente y el número del pedido', async function () {
    repositorio.listar.mockResolvedValue([[crearFila()], 1]);

    const { facturas } = await servicio.listar({});

    expect(facturas).toEqual([
      {
        numero: 8,
        fecha: FECHA.toISOString(),
        formaPago: 'financiado',
        plazoDias: 30,
        fechaVencimiento: VENCIMIENTO.toISOString(),
        total: 61800,
        saldo: 50000.5,
        estado: 'pendiente',
        cliente: { id: 2, nombre: 'Tienda La Esquina' },
        pedido: { numero: 3 },
      },
    ]);
  });

  describe('buscarClientes', function () {
    it('recorta el texto antes de buscar', async function () {
      await servicio.buscarClientes({ busqueda: '  esquina ' });

      expect(repositorio.buscarClientesPorNombre).toHaveBeenCalledWith('esquina');
    });

    it.each([[{}], [{ busqueda: '' }], [{ busqueda: '   ' }]])(
      'sin texto en %j busca sin filtro de nombre',
      async function (filtro) {
        await servicio.buscarClientes(filtro);

        expect(repositorio.buscarClientesPorNombre).toHaveBeenCalledWith(null);
      },
    );

    it('ordena de forma natural y desempata por id', async function () {
      repositorio.buscarClientesPorNombre.mockResolvedValue([
        { id: 3, nombre: 'Tienda 10' },
        { id: 5, nombre: 'Tienda 2' },
        { id: 4, nombre: 'Tienda 2' },
      ]);

      await expect(servicio.buscarClientes({})).resolves.toEqual([
        { id: 4, nombre: 'Tienda 2' },
        { id: 5, nombre: 'Tienda 2' },
        { id: 3, nombre: 'Tienda 10' },
      ]);
    });

    it('devuelve como máximo 10 coincidencias, después de ordenar', async function () {
      repositorio.buscarClientesPorNombre.mockResolvedValue(
        Array.from({ length: 12 }, function (_valor, indice) {
          return { id: indice + 1, nombre: `Tienda ${12 - indice}` };
        }),
      );

      const clientes = await servicio.buscarClientes({});

      expect(clientes).toHaveLength(MAXIMO_CLIENTES_FILTRO);
      expect(clientes[0].nombre).toBe('Tienda 1');
      expect(clientes[9].nombre).toBe('Tienda 10');
    });
  });

  describe('obtenerDetalle', function () {
    function crearDetalle(): FacturaDetallada {
      return {
        numero: 8,
        fecha: FECHA,
        formaPago: 'financiado',
        fechaVencimiento: VENCIMIENTO,
        periodicidadCuotas: null,
        numeroCuotas: null,
        fechaInicioCuotas: null,
        cuotas: [],
        pagos: [
          {
            id: 70,
            monto: new Prisma.Decimal('10000'),
            medio: 'efectivo',
            fecha: FECHA,
            confirmado: true,
            cuadreId: 4,
            recibidoPor: { id: 3, nombre: 'Carlos' },
            excepcion: null,
          },
          {
            id: 71,
            monto: new Prisma.Decimal('500.5'),
            medio: 'transferencia',
            fecha: FECHA,
            confirmado: false,
            cuadreId: null,
            recibidoPor: { id: 2, nombre: 'Laura' },
            excepcion: { id: 9, estado: 'abierta', custodia: 'sin_verificar', resultado: null },
          },
        ],
        total: new Prisma.Decimal('63800'),
        saldo: new Prisma.Decimal('63800'),
        estado: 'pendiente',
        pedido: {
          numero: 3,
          estado: 'facturado',
          cliente: { id: 2, nombre: 'Tienda La Esquina' },
          detalles: [
            {
              varianteId: 10,
              cantidad: 2,
              precioUnitario: new Prisma.Decimal('22000'),
              devoluciones: [],
              variante: {
                nombre: 'Azul',
                codigo: 'T-AZ',
                producto: { codigo: 'P-007', nombre: 'Toalla', manejaVariantes: true },
              },
            },
            {
              varianteId: 11,
              cantidad: 2,
              precioUnitario: new Prisma.Decimal('9900.5'),
              devoluciones: [],
              variante: {
                nombre: 'Única',
                codigo: null,
                producto: { codigo: 'P-001', nombre: 'Escoba', manejaVariantes: false },
              },
            },
          ],
        },
      };
    }

    it('mapea pago, vencimiento, cliente, pedido y líneas con subtotales', async function () {
      repositorio.buscarDetalle.mockResolvedValue(crearDetalle());

      await expect(servicio.obtenerDetalle(8)).resolves.toEqual({
        numero: 8,
        fecha: FECHA.toISOString(),
        formaPago: 'financiado',
        plazoDias: 30,
        fechaVencimiento: VENCIMIENTO.toISOString(),
        total: 63800,
        saldo: 63800,
        estado: 'pendiente',
        cliente: { id: 2, nombre: 'Tienda La Esquina' },
        pedido: { numero: 3, estado: 'facturado' },
        planCuotas: null,
        pagos: [
          {
            id: 70,
            monto: 10000,
            medio: 'efectivo',
            fecha: FECHA.toISOString(),
            recibidoPor: { id: 3, nombre: 'Carlos' },
            estado: 'cuadrado',
            excepcion: null,
          },
          {
            id: 71,
            monto: 500.5,
            medio: 'transferencia',
            fecha: FECHA.toISOString(),
            recibidoPor: { id: 2, nombre: 'Laura' },
            estado: 'pendiente',
            excepcion: { id: 9, estado: 'abierta', custodia: 'sin_verificar', resultado: null },
          },
        ],
        lineas: [
          {
            varianteId: 10,
            codigo: 'P-007',
            producto: 'Toalla',
            variante: 'Azul',
            codigoVariante: 'T-AZ',
            cantidad: 2,
            precioUnitario: 22000,
            subtotal: 44000,
          },
          {
            varianteId: 11,
            codigo: 'P-001',
            producto: 'Escoba',
            variante: null,
            codigoVariante: null,
            cantidad: 2,
            precioUnitario: 9900.5,
            subtotal: 19801,
          },
        ],
      });
      expect(repositorio.buscarDetalle).toHaveBeenCalledWith(8);
    });

    it('responde 404 si la factura no existe', async function () {
      repositorio.buscarDetalle.mockResolvedValue(null);

      await expect(servicio.obtenerDetalle(99)).rejects.toThrow(
        new NotFoundException(MENSAJE_FACTURA_INEXISTENTE),
      );
    });
  });
});
