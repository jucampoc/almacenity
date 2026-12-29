import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { calcularPrecioMayorista } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { Prisma, type CatalogoMayorista } from '../../generated/prisma/client';
import { preciosCatalogo } from '../catalogo/catalogo.service';
import { MayoristaController } from './mayorista.controller';
import type { MayoristaRepository } from './mayorista.repository';
import { MayoristaService } from './mayorista.service';

const CODIGO = 'c'.repeat(32);
const FECHA = new Date('2026-12-29T12:00:00.000Z');

function catalogo(cambios: Partial<CatalogoMayorista> = {}): CatalogoMayorista {
  return {
    empresaId: 7,
    activo: true,
    codigo: CODIGO,
    descuentoPorcentaje: new Prisma.Decimal('15'),
    compraMinima: new Prisma.Decimal('200000'),
    creadoEn: FECHA,
    actualizadoEn: FECHA,
    ...cambios,
  };
}

describe('Precio mayorista', function () {
  it.each([
    ['descuento general', 10000, null, { descuentoGeneral: 20, precioMayorista: null }, 8000],
    ['precio propio', 10000, null, { descuentoGeneral: 20, precioMayorista: 9000 }, 9000],
    ['sin configurar', 10000, 5, { descuentoGeneral: null, precioMayorista: null }, 9500],
    ['promoción pública mejor', 10000, 30, { descuentoGeneral: 20, precioMayorista: null }, 7000],
    ['precio propio mayor', 10000, null, { descuentoGeneral: null, precioMayorista: 12000 }, 10000],
  ])('%s', function (_caso, normal, descuento, condiciones, esperado) {
    expect(calcularPrecioMayorista(normal, descuento, condiciones)).toBe(esperado);
  });

  it('el catálogo muestra el precio normal y la rebaja efectiva', function () {
    const producto = {
      precios: [{ precio: 10000, vigenteDesde: new Date(0) }],
      descuentoPorcentaje: null,
      precioMayorista: new Prisma.Decimal('7500'),
    };

    expect(preciosCatalogo(producto, FECHA)).toEqual({
      precio: 10000,
      precioNormal: 10000,
      descuentoPorcentaje: null,
    });
    expect(preciosCatalogo(producto, FECHA, { descuentoGeneral: 10, compraMinima: null })).toEqual({
      precio: 7500,
      precioNormal: 10000,
      descuentoPorcentaje: 25,
    });
  });
});

describe('Enlace mayorista', function () {
  const publico = jest.fn();
  const propio = jest.fn();
  const servicio = new MayoristaService({ publico, propio } as unknown as MayoristaRepository);

  beforeEach(function () {
    publico.mockReset().mockResolvedValue(catalogo());
    propio.mockReset().mockResolvedValue(catalogo());
  });

  it('con el código activo entrega las condiciones', async function () {
    await expect(servicio.exigir(7, CODIGO)).resolves.toEqual({
      descuentoGeneral: 15,
      compraMinima: 200000,
    });
  });

  it.each([
    ['inactivo', catalogo({ activo: false })],
    ['con otro código', catalogo({ codigo: 'd'.repeat(32) })],
    ['sin configurar', null],
  ])('responde 404 con un catálogo %s', async function (_caso, guardado) {
    publico.mockResolvedValue(guardado);
    await expect(servicio.exigir(7, CODIGO)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('no consulta la base con un código mal formado', async function () {
    await expect(servicio.exigir(7, 'productos')).rejects.toBeInstanceOf(NotFoundException);
    expect(publico).not.toHaveBeenCalled();
  });

  it('el apartado de enlaces solo recibe el código si está activo', async function () {
    await expect(servicio.codigoActivo(7)).resolves.toBe(CODIGO);
    propio.mockResolvedValue(catalogo({ activo: false }));
    await expect(servicio.codigoActivo(7)).resolves.toBeNull();
  });

  it.each(['empleado', 'cliente', 'desarrollador'])(
    'rechaza a la clase %s en la configuración',
    async function (clase) {
      const usuario = { sub: 1, empresaId: 7, clase } as UsuarioAutenticado;
      await expect(new MayoristaController(servicio).consultar(usuario)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(propio).not.toHaveBeenCalled();
    },
  );
});
