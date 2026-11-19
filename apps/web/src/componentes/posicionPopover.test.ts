import { calcularPosicionPopover } from './posicionPopover';

const PANEL = { ancho: 320, alto: 200 };
const VENTANA = { ancho: 1024, alto: 768 };

function boton(left: number, top: number) {
  return { left, top, bottom: top + 48, width: 48 };
}

describe('calcularPosicionPopover', function () {
  it('lo ubica debajo del botón, centrado respecto a él', function () {
    expect(calcularPosicionPopover(boton(500, 100), PANEL, VENTANA)).toEqual({
      modo: 'debajo',
      izquierda: 364,
      arriba: 156,
    });
  });

  it('cerca del borde izquierdo o derecho lo mantiene dentro de la ventana', function () {
    expect(calcularPosicionPopover(boton(0, 100), PANEL, VENTANA)).toMatchObject({
      izquierda: 16,
    });
    expect(calcularPosicionPopover(boton(1000, 100), PANEL, VENTANA)).toMatchObject({
      izquierda: 1024 - 320 - 16,
    });
  });

  it('si no cabe debajo lo pone encima del botón', function () {
    expect(calcularPosicionPopover(boton(500, 650), PANEL, VENTANA)).toEqual({
      modo: 'encima',
      izquierda: 364,
      arriba: 650 - 8 - 200,
    });
  });

  it('si no cabe ni debajo ni encima lo limita al alto de la ventana', function () {
    expect(calcularPosicionPopover(boton(500, 100), { ancho: 320, alto: 700 }, VENTANA)).toEqual({
      modo: 'debajo',
      izquierda: 364,
      arriba: 768 - 700 - 16,
    });
  });

  it('en pantallas angostas o si el panel no cabe a lo ancho lo centra', function () {
    expect(calcularPosicionPopover(boton(100, 100), PANEL, { ancho: 375, alto: 667 })).toEqual({
      modo: 'centrado',
    });
    expect(
      calcularPosicionPopover(
        boton(100, 100),
        { ancho: 600, alto: 200 },
        { ancho: 620, alto: 700 },
      ),
    ).toEqual({ modo: 'centrado' });
  });
});
