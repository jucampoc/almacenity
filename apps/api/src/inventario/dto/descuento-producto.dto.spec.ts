import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActualizarProductoDto } from './actualizar-producto.dto';
import { CrearProductoDto } from './crear-producto.dto';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

const PRODUCTO = {
  codigo: 'P-900',
  nombre: 'Producto',
  categoriaId: 1,
  precio: 9900,
  manejaVariantes: false,
  variantes: [{ costo: 100, stockMinimo: 0 }],
};

type ClaseDto = new () => CrearProductoDto | ActualizarProductoDto;

async function erroresDe(clase: ClaseDto, datos: object) {
  const instancia: object = plainToInstance(clase, datos);
  const resultado = await validate(instancia, { stopAtFirstError: true });
  return resultado
    .filter(function (error) {
      return error.property === 'descuentoPorcentaje';
    })
    .flatMap(function (error) {
      return Object.values(error.constraints ?? {});
    });
}

describe('validación del descuento', function () {
  it.each([
    [CrearProductoDto as ClaseDto, PRODUCTO],
    [ActualizarProductoDto as ClaseDto, {}],
  ])(
    '%p acepta 0, 100, fracciones de 2 decimales, null y la ausencia',
    async function (clase, base) {
      for (const descuentoPorcentaje of [0, 100, 12.5, 33.33, null, undefined]) {
        await expect(erroresDe(clase, { ...base, descuentoPorcentaje })).resolves.toEqual([]);
      }
    },
  );

  it.each([
    [CrearProductoDto as ClaseDto, PRODUCTO],
    [ActualizarProductoDto as ClaseDto, {}],
  ])(
    '%p rechaza valores fuera de rango, con más de 2 decimales o que no son números',
    async function (clase, base) {
      await expect(erroresDe(clase, { ...base, descuentoPorcentaje: -0.01 })).resolves.toEqual([
        MENSAJES_INVENTARIO.descuentoRango,
      ]);
      await expect(erroresDe(clase, { ...base, descuentoPorcentaje: 100.01 })).resolves.toEqual([
        MENSAJES_INVENTARIO.descuentoRango,
      ]);
      await expect(erroresDe(clase, { ...base, descuentoPorcentaje: 12.345 })).resolves.toEqual([
        MENSAJES_INVENTARIO.descuentoNumero,
      ]);
      await expect(erroresDe(clase, { ...base, descuentoPorcentaje: '10' })).resolves.toEqual([
        MENSAJES_INVENTARIO.descuentoNumero,
      ]);
      await expect(erroresDe(clase, { ...base, descuentoPorcentaje: Number.NaN })).resolves.toEqual(
        [MENSAJES_INVENTARIO.descuentoNumero],
      );
    },
  );
});
