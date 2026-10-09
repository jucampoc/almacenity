import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Origen, Prisma, TipoMovimiento } from '../../generated/prisma/client';
import { decodificarCursor, codificarCursor } from './historial';
import { MovimientosRepository } from './movimientos.repository';
import { MovimientosService } from './movimientos.service';

const FECHA = new Date('2026-10-07T05:16:28.737Z');

function crearMovimiento(id: number, cambios: Record<string, unknown> = {}) {
  return {
    id,
    varianteId: 8,
    usuarioId: 2,
    tipo: TipoMovimiento.salida,
    cantidad: -3,
    costoUnitario: new Prisma.Decimal('14000.50'),
    stockResultante: 5,
    motivo: 'Pérdida',
    pedidoId: null,
    origen: Origen.persona,
    fecha: FECHA,
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    variante: { id: 8, nombre: 'Azul' },
    usuario: { id: 2, nombre: 'Encargada de prueba' },
    ...cambios,
  };
}

describe('MovimientosService (historial)', function () {
  const repositorio = { buscarProductoHistorial: jest.fn(), listarHistorial: jest.fn() };
  const servicio = new MovimientosService(repositorio as unknown as MovimientosRepository);

  beforeEach(function () {
    repositorio.buscarProductoHistorial.mockReset();
    repositorio.listarHistorial.mockReset();
    repositorio.buscarProductoHistorial.mockResolvedValue({
      id: 7,
      manejaVariantes: true,
      variantes: [{ id: 7 }, { id: 8 }, { id: 9 }],
    });
    repositorio.listarHistorial.mockResolvedValue([]);
  });

  it('consulta todas las variantes del producto, con limite 50 + 1 por defecto', async function () {
    await servicio.listarHistorial(7, {});

    expect(repositorio.listarHistorial).toHaveBeenCalledWith({
      varianteIds: [7, 8, 9],
      tipo: undefined,
      fecha: {},
      cursor: null,
      cantidad: 51,
    });
  });

  it('pasa la variante, el tipo, las fechas en Bogotá y el cursor decodificado', async function () {
    const cursor = codificarCursor({ fecha: FECHA, id: 20 });

    await servicio.listarHistorial(7, {
      varianteId: 8,
      tipo: 'ajuste',
      desde: '2026-10-01',
      hasta: '2026-10-06',
      cursor,
      limite: 2,
    });

    expect(repositorio.listarHistorial).toHaveBeenCalledWith({
      varianteIds: [8],
      tipo: 'ajuste',
      fecha: {
        gte: new Date('2026-10-01T05:00:00.000Z'),
        lt: new Date('2026-10-07T05:00:00.000Z'),
      },
      cursor: { fecha: FECHA, id: 20 },
      cantidad: 3,
    });
  });

  it('con limite + 1 filas devuelve el siguiente cursor del último elemento', async function () {
    repositorio.listarHistorial.mockResolvedValue([
      crearMovimiento(30),
      crearMovimiento(29),
      crearMovimiento(28),
    ]);

    const pagina = await servicio.listarHistorial(7, { limite: 2 });

    expect(
      pagina.movimientos.map(function (movimiento) {
        return movimiento.id;
      }),
    ).toEqual([30, 29]);
    expect(decodificarCursor(pagina.siguienteCursor as string)).toEqual({ fecha: FECHA, id: 29 });
  });

  it('convierte cada movimiento con su variante, costo, usuario y fecha ISO', async function () {
    repositorio.listarHistorial.mockResolvedValue([crearMovimiento(30)]);

    const pagina = await servicio.listarHistorial(7, {});

    expect(pagina).toEqual({
      movimientos: [
        {
          id: 30,
          fecha: FECHA.toISOString(),
          tipo: 'salida',
          cantidad: -3,
          variante: { id: 8, nombre: 'Azul' },
          costoUnitario: 14000.5,
          stockResultante: 5,
          motivo: 'Pérdida',
          usuario: { id: 2, nombre: 'Encargada de prueba' },
          origen: 'persona',
          pedidoId: null,
        },
      ],
      siguienteCursor: null,
    });
  });

  it('la variante es null si el producto no maneja variantes y el costo puede ser null', async function () {
    repositorio.buscarProductoHistorial.mockResolvedValue({
      id: 1,
      manejaVariantes: false,
      variantes: [{ id: 1 }],
    });
    repositorio.listarHistorial.mockResolvedValue([
      crearMovimiento(1, { costoUnitario: null, variante: { id: 1, nombre: 'Única' } }),
    ]);

    const [movimiento] = (await servicio.listarHistorial(1, {})).movimientos;

    expect(movimiento.variante).toBeNull();
    expect(movimiento.costoUnitario).toBeNull();
  });

  it('responde 404 si el producto no existe', async function () {
    repositorio.buscarProductoHistorial.mockResolvedValue(null);

    await expect(servicio.listarHistorial(99, {})).rejects.toThrow(
      new NotFoundException('El producto no existe'),
    );
  });

  it('responde 400 si la variante no pertenece al producto', async function () {
    await expect(servicio.listarHistorial(7, { varianteId: 1 })).rejects.toThrow(
      new BadRequestException('La variante no pertenece al producto'),
    );
    expect(repositorio.listarHistorial).not.toHaveBeenCalled();
  });

  it('responde 400 con un cursor mal formado o desde posterior a hasta sin consultar', async function () {
    await expect(servicio.listarHistorial(7, { cursor: 'xyz' })).rejects.toThrow(
      new BadRequestException('El cursor no es válido'),
    );
    await expect(
      servicio.listarHistorial(7, { desde: '2026-10-07', hasta: '2026-10-01' }),
    ).rejects.toThrow(BadRequestException);
    expect(repositorio.buscarProductoHistorial).not.toHaveBeenCalled();
  });
});
