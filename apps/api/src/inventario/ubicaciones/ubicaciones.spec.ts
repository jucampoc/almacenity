import { normalizarTextoUbicacion, normalizarUbicacion, ordenarUbicaciones } from './ubicaciones';

function ubicacion(id: number, cuarto: string, caja: string) {
  return { id, cuarto, caja, productos: 0 };
}

describe('normalizarTextoUbicacion', function () {
  it.each([
    ['  cuarto   1 ', 'cuarto 1'],
    ['Caja\t 2', 'Caja 2'],
    ['CAJA 2', 'CAJA 2'],
    ['Bodega   del  fondo', 'Bodega del fondo'],
    ['   ', ''],
  ])('convierte "%s" en "%s"', function (entrada: string, esperado: string) {
    expect(normalizarTextoUbicacion(entrada)).toBe(esperado);
  });

  it('normaliza cuarto y caja a la vez', function () {
    expect(normalizarUbicacion({ cuarto: ' Cuarto  3 ', caja: 'caja   1' })).toEqual({
      cuarto: 'Cuarto 3',
      caja: 'caja 1',
    });
  });
});

describe('ordenarUbicaciones', function () {
  it('ordena por cuarto y luego por caja en orden natural sin distinguir mayúsculas', function () {
    const ordenadas = ordenarUbicaciones([
      ubicacion(1, 'Cuarto 10', 'Caja 1'),
      ubicacion(2, 'Cuarto 2', 'Caja 10'),
      ubicacion(3, 'cuarto 2', 'Caja 2'),
      ubicacion(4, 'Cuarto 1', 'Caja 1'),
    ]);

    expect(
      ordenadas.map(function (item) {
        return item.id;
      }),
    ).toEqual([4, 3, 2, 1]);
  });
});
