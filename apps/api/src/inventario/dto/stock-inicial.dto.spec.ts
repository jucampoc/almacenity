import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CrearProductoDto } from './crear-producto.dto';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

async function errores(stockInicial: unknown): Promise<string[]> {
  const dto = plainToInstance(CrearProductoDto, {
    codigo: 'P-1',
    nombre: 'Producto',
    categoriaId: 1,
    precio: 100,
    manejaVariantes: false,
    variantes: [{ costo: 10, stockMinimo: 0, stockInicial }],
  });
  const resultado = await validate(dto, { stopAtFirstError: true });
  return resultado.flatMap(function recorrer(error): string[] {
    return [...Object.values(error.constraints ?? {}), ...(error.children ?? []).flatMap(recorrer)];
  });
}

describe('stock inicial en CrearProductoDto', function () {
  it.each([0, 1, 250, undefined])('acepta %p', async function (valor) {
    await expect(errores(valor)).resolves.toEqual([]);
  });

  it.each([
    [-1, MENSAJES_INVENTARIO.stockInicialMinimo],
    [1.5, MENSAJES_INVENTARIO.stockInicialEntero],
    ['3', MENSAJES_INVENTARIO.stockInicialEntero],
    [Number.NaN, MENSAJES_INVENTARIO.stockInicialEntero],
  ])('rechaza %p', async function (valor, mensaje) {
    await expect(errores(valor)).resolves.toEqual([mensaje]);
  });
});
