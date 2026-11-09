import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../generated/prisma/client';
import { VentasRepository } from '../ventas.repository';
import { FacturasRepository, type FacturaConPedido } from './facturas.repository';
import { FacturasService, POR_PAGINA_FACTURAS } from './facturas.service';

const FECHA = new Date('2026-10-14T15:00:00.000Z');
const VENCIMIENTO = new Date('2026-11-14T04:59:59.999Z');

function crearFila(): FacturaConPedido {
  return {
    id: 1,
    numero: 8,
    pedidoId: 30,
    fecha: FECHA,
    formaPago: 'financiado',
    fechaVencimiento: VENCIMIENTO,
    total: new Prisma.Decimal('61800'),
    saldo: new Prisma.Decimal('50000.5'),
    estado: 'pendiente',
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    pedido: {
      numero: 3,
      estado: 'facturado',
      actualizadoEn: FECHA,
      cliente: {
        id: 2,
        nombre: 'Tienda La Esquina',
        telefono: '3000000101',
        direccion: 'Calle 10 # 5-20',
        usuarioId: null,
      },
    },
  };
}

describe('FacturasService.listar', function () {
  let servicio: FacturasService;
  const repositorio = { listar: jest.fn() };

  beforeEach(async function () {
    repositorio.listar.mockReset();
    repositorio.listar.mockResolvedValue([[], 0]);
    const modulo = await Test.createTestingModule({
      providers: [
        FacturasService,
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

  it('mapea el resumen con montos numéricos, cliente y pedido', async function () {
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
        pedido: { numero: 3, version: FECHA.toISOString(), estado: 'facturado' },
        cliente: {
          id: 2,
          nombre: 'Tienda La Esquina',
          telefono: '3000000101',
          direccion: 'Calle 10 # 5-20',
          tieneCuenta: false,
        },
      },
    ]);
  });
});
