import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { InventarioRepository } from './inventario.repository';
import { InventarioService } from './inventario.service';
import { MovimientosService } from './movimientos/movimientos.service';

const AHORA = new Date('2026-10-07T12:00:00.000Z');

function crearVariante(stockMinimo: number) {
  return {
    id: 8,
    productoId: 7,
    nombre: 'Azul',
    codigo: null,
    stockActual: 2,
    stockReservado: 0,
    stockMinimo,
    costoPromedio: new Prisma.Decimal('14000.00'),
    activo: false,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

describe('InventarioService (variantes)', function () {
  let servicio: InventarioService;
  const repositorio = { buscarVariante: jest.fn(), actualizarStockMinimo: jest.fn() };

  beforeEach(async function () {
    repositorio.buscarVariante.mockReset();
    repositorio.actualizarStockMinimo.mockReset();
    const modulo = await Test.createTestingModule({
      providers: [
        InventarioService,
        { provide: InventarioRepository, useValue: repositorio },
        { provide: MovimientosService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(InventarioService);
  });

  it('actualiza solo el stock mínimo, también en una variante inactiva', async function () {
    repositorio.buscarVariante.mockResolvedValue(crearVariante(5));
    repositorio.actualizarStockMinimo.mockResolvedValue(crearVariante(2));

    const variante = await servicio.actualizarVariante(
      8,
      { stockMinimo: 2 },
      PERMISOS_ROL_PREDETERMINADO.encargada,
    );

    expect(repositorio.actualizarStockMinimo).toHaveBeenCalledWith(8, 2);
    expect(variante).toMatchObject({ id: 8, stockMinimo: 2, stockDisponible: 2, activo: false });
  });

  it('responde 404 si la variante no existe', async function () {
    repositorio.buscarVariante.mockResolvedValue(null);

    await expect(
      servicio.actualizarVariante(999, { stockMinimo: 2 }, PERMISOS_ROL_PREDETERMINADO.encargada),
    ).rejects.toThrow(new NotFoundException('La variante no existe'));
    expect(repositorio.actualizarStockMinimo).not.toHaveBeenCalled();
  });
});
