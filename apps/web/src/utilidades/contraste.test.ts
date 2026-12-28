import { colorDeTexto, luminancia } from './contraste';

function contraste(a: string, b: string): number {
  const [menor, mayor] = [luminancia(a), luminancia(b)].sort(function (x, y) {
    return x - y;
  });
  return (mayor + 0.05) / (menor + 0.05);
}

describe('colorDeTexto', function () {
  it.each([
    ['#ffffff', '#000000'],
    ['#ffeb3b', '#000000'],
    ['#0b6aa2', '#ffffff'],
    ['#000000', '#ffffff'],
  ])('sobre %s usa %s', function (fondo, texto) {
    expect(colorDeTexto(fondo)).toBe(texto);
  });

  it('siempre alcanza el contraste mínimo de lectura', function () {
    const niveles = ['00', '33', '66', '77', '99', 'cc', 'ff'];
    for (const rojo of niveles) {
      for (const verde of niveles) {
        for (const azul of niveles) {
          const fondo = `#${rojo}${verde}${azul}`;
          expect(contraste(fondo, colorDeTexto(fondo))).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
