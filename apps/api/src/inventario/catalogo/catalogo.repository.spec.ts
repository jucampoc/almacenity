import { condicionVisible } from './catalogo.repository';

describe('condicionVisible', function () {
  it('exige producto activo, al menos una variante activa y un precio que ya rige', function () {
    const ahora = new Date('2026-10-08T15:00:00.000Z');

    expect(condicionVisible(ahora)).toEqual({
      activo: true,
      variantes: { some: { activo: true } },
      precios: { some: { vigenteDesde: { lte: ahora } } },
    });
  });
});
