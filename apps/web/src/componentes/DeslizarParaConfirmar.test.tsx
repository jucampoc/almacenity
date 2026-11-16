import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { DeslizarParaConfirmar } from './DeslizarParaConfirmar';

const ANCHO_PISTA = 308;
const ANCHO_PERILLA = 48;
const RECORRIDO = ANCHO_PISTA - ANCHO_PERILLA - 8;
const INICIO = 20;

function medir(this: HTMLElement): DOMRect {
  const ancho = this.getAttribute('role') === 'slider' ? ANCHO_PERILLA : ANCHO_PISTA;
  return {
    width: ancho,
    height: 48,
    top: 0,
    left: 0,
    right: ancho,
    bottom: 48,
    x: 0,
    y: 0,
  } as DOMRect;
}

function Prueba({
  enviando = false,
  alConfirmar,
}: {
  enviando?: boolean;
  alConfirmar: () => void;
}) {
  return (
    <DeslizarParaConfirmar
      etiqueta="Desliza para marcar entregado"
      nombre="Marcar entregado pedido #16"
      textoEnviando="Registrando entrega…"
      enviando={enviando}
      icono={CircleCheck}
      alConfirmar={alConfirmar}
    />
  );
}

function control() {
  return screen.getByRole('slider', { name: 'Marcar entregado pedido #16' });
}

type Puntero = 'MouseLeft' | 'TouchA';

async function deslizar(
  usuario: ReturnType<typeof userEvent.setup>,
  distancia: number,
  puntero: Puntero = 'MouseLeft',
) {
  const perilla = control();
  await usuario.pointer([
    { keys: `[${puntero}>]`, target: perilla, coords: { clientX: INICIO } },
    {
      pointerName: puntero === 'TouchA' ? 'TouchA' : 'mouse',
      target: perilla,
      coords: { clientX: INICIO + distancia / 2 },
    },
    {
      pointerName: puntero === 'TouchA' ? 'TouchA' : 'mouse',
      target: perilla,
      coords: { clientX: INICIO + distancia },
    },
    { keys: `[/${puntero}]`, target: perilla, coords: { clientX: INICIO + distancia } },
  ]);
}

describe('DeslizarParaConfirmar', function () {
  beforeEach(function () {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(medir);
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  it('es un control deslizante accesible con instrucciones y empieza en 0', function () {
    render(<Prueba alConfirmar={vi.fn()} />);

    expect(control()).toHaveAttribute('aria-valuenow', '0');
    expect(control()).toHaveAttribute('aria-valuemin', '0');
    expect(control()).toHaveAttribute('aria-valuemax', '100');
    expect(control()).toHaveAttribute('aria-disabled', 'false');
    expect(control()).toHaveAttribute('tabindex', '0');
    expect(control()).toHaveAccessibleDescription(
      'Desliza el control hasta el final, o usa la flecha derecha o la tecla Fin, para confirmar.',
    );
    expect(screen.getByText('Desliza para marcar entregado')).toBeInTheDocument();
    expect(control().className).toContain('h-12');
    expect(control().className).toContain('w-12');
    expect(control().className).toContain('touch-none');
  });

  it.each([
    ['el mouse', 'MouseLeft'],
    ['el tacto', 'TouchA'],
  ] as const)(
    'con %s confirma solo al completar el deslizamiento',
    async function (_caso, puntero) {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);

      await deslizar(usuario, RECORRIDO, puntero);

      expect(alConfirmar).toHaveBeenCalledTimes(1);
      expect(control()).toHaveAttribute('aria-valuenow', '100');
      expect(control()).toHaveAttribute('aria-disabled', 'true');
    },
  );

  it('mientras arrastra refleja el avance sin confirmar', async function () {
    const usuario = userEvent.setup();
    const alConfirmar = vi.fn();
    render(<Prueba alConfirmar={alConfirmar} />);
    const perilla = control();

    await usuario.pointer([
      { keys: '[MouseLeft>]', target: perilla, coords: { clientX: INICIO } },
      { target: perilla, coords: { clientX: INICIO + RECORRIDO / 2 } },
    ]);

    expect(control()).toHaveAttribute('aria-valuenow', '50');
    expect(alConfirmar).not.toHaveBeenCalled();
    await usuario.pointer({ keys: '[/MouseLeft]', target: perilla });
  });

  it.each([
    ['a la mitad', RECORRIDO / 2],
    ['casi al final', RECORRIDO * 0.85],
    ['sin moverse', 0],
    ['hacia la izquierda', -100],
  ])('soltar %s vuelve al inicio sin confirmar', async function (_caso, distancia) {
    const usuario = userEvent.setup();
    const alConfirmar = vi.fn();
    render(<Prueba alConfirmar={alConfirmar} />);

    await deslizar(usuario, distancia);

    expect(alConfirmar).not.toHaveBeenCalled();
    expect(control()).toHaveAttribute('aria-valuenow', '0');
    expect(control()).toHaveAttribute('aria-disabled', 'false');
  });

  it('un gesto cancelado por el sistema vuelve al inicio sin confirmar', function () {
    const alConfirmar = vi.fn();
    render(<Prueba alConfirmar={alConfirmar} />);

    fireEvent.pointerDown(control(), { clientX: INICIO, pointerType: 'touch', button: 0 });
    fireEvent.pointerMove(window, { clientX: INICIO + RECORRIDO });
    fireEvent.pointerCancel(window);

    expect(alConfirmar).not.toHaveBeenCalled();
    expect(control()).toHaveAttribute('aria-valuenow', '0');
  });

  it('el botón derecho del mouse no arrastra', async function () {
    const usuario = userEvent.setup();
    const alConfirmar = vi.fn();
    render(<Prueba alConfirmar={alConfirmar} />);

    await deslizar(usuario, RECORRIDO, 'MouseRight' as Puntero);

    expect(alConfirmar).not.toHaveBeenCalled();
    expect(control()).toHaveAttribute('aria-valuenow', '0');
  });

  describe('teclado', function () {
    it('la flecha derecha avanza por pasos y confirma al llegar al final', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);
      control().focus();

      await usuario.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');

      expect(control()).toHaveAttribute('aria-valuenow', '75');
      expect(alConfirmar).not.toHaveBeenCalled();

      await usuario.keyboard('{ArrowRight}');

      expect(alConfirmar).toHaveBeenCalledTimes(1);
      expect(control()).toHaveAttribute('aria-valuenow', '100');
    });

    it('la flecha arriba también avanza y la flecha abajo retrocede', async function () {
      const usuario = userEvent.setup();
      render(<Prueba alConfirmar={vi.fn()} />);
      control().focus();

      await usuario.keyboard('{ArrowUp}{ArrowUp}');
      expect(control()).toHaveAttribute('aria-valuenow', '50');
      await usuario.keyboard('{ArrowDown}');
      expect(control()).toHaveAttribute('aria-valuenow', '25');
    });

    it('Fin confirma de inmediato', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);
      control().focus();

      await usuario.keyboard('{End}');

      expect(alConfirmar).toHaveBeenCalledTimes(1);
    });

    it('la flecha izquierda, Inicio, Escape y salir del control retroceden sin confirmar', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(
        <>
          <Prueba alConfirmar={alConfirmar} />
          <button type="button">Otro</button>
        </>,
      );
      control().focus();

      await usuario.keyboard('{ArrowRight}{ArrowRight}{ArrowLeft}');
      expect(control()).toHaveAttribute('aria-valuenow', '25');
      await usuario.keyboard('{ArrowRight}{Home}');
      expect(control()).toHaveAttribute('aria-valuenow', '0');
      await usuario.keyboard('{ArrowRight}{Escape}');
      expect(control()).toHaveAttribute('aria-valuenow', '0');
      await usuario.keyboard('{ArrowRight}{ArrowRight}');
      await usuario.tab();
      expect(control()).toHaveAttribute('aria-valuenow', '0');
      expect(alConfirmar).not.toHaveBeenCalled();
    });

    it('Enter y Espacio no confirman', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);
      control().focus();

      await usuario.keyboard('{Enter} ');

      expect(alConfirmar).not.toHaveBeenCalled();
      expect(control()).toHaveAttribute('aria-valuenow', '0');
    });
  });

  describe('envíos duplicados', function () {
    it('después de confirmar ignora nuevos gestos y teclas', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);

      await deslizar(usuario, RECORRIDO);
      await deslizar(usuario, RECORRIDO);
      control().focus();
      await usuario.keyboard('{End}{ArrowRight}');

      expect(alConfirmar).toHaveBeenCalledTimes(1);
    });

    it('soltar al final y pulsar Fin en el mismo instante confirma una sola vez', function () {
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);

      fireEvent.pointerDown(control(), { clientX: INICIO, pointerType: 'mouse', button: 0 });
      fireEvent.pointerMove(window, { clientX: INICIO + RECORRIDO });
      fireEvent.pointerUp(window, { clientX: INICIO + RECORRIDO });
      fireEvent.keyDown(control(), { key: 'End' });

      expect(alConfirmar).toHaveBeenCalledTimes(1);
    });

    it('si se confirma con teclado durante un arrastre, soltar al final no confirma otra vez', function () {
      const alConfirmar = vi.fn();
      render(<Prueba alConfirmar={alConfirmar} />);

      fireEvent.pointerDown(control(), { clientX: INICIO, pointerType: 'mouse', button: 0 });
      fireEvent.keyDown(control(), { key: 'End' });
      fireEvent.pointerMove(window, { clientX: INICIO + RECORRIDO });
      fireEvent.pointerUp(window, { clientX: INICIO + RECORRIDO });

      expect(alConfirmar).toHaveBeenCalledTimes(1);
      expect(control()).toHaveAttribute('aria-valuenow', '100');
    });

    it('mientras envía está deshabilitado, lo anuncia y no responde', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      render(<Prueba enviando alConfirmar={alConfirmar} />);

      expect(control()).toHaveAttribute('aria-disabled', 'true');
      expect(control()).toHaveAttribute('aria-busy', 'true');
      expect(control()).toHaveAttribute('aria-valuetext', 'Registrando entrega…');
      expect(screen.getByText('Registrando entrega…')).toBeInTheDocument();

      await deslizar(usuario, RECORRIDO);
      control().focus();
      await usuario.keyboard('{End}');

      expect(alConfirmar).not.toHaveBeenCalled();
    });

    it('confirmar con teclado durante el arrastre envía una sola vez', async function () {
      const usuario = userEvent.setup();
      const alConfirmar = vi.fn();
      function Envoltura() {
        const [enviando, asignarEnviando] = useState(false);
        return (
          <Prueba
            enviando={enviando}
            alConfirmar={function () {
              alConfirmar();
              asignarEnviando(true);
            }}
          />
        );
      }
      render(<Envoltura />);
      control().focus();

      await usuario.keyboard('{End}{End}');
      await deslizar(usuario, RECORRIDO);

      expect(alConfirmar).toHaveBeenCalledTimes(1);
    });
  });
});
