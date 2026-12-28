import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GraficaBarras, type DatoBarra } from './GraficaBarras';
import { GraficaColumnas, type DatoColumna } from './GraficaColumnas';

const DIAS: DatoColumna[] = [
  {
    clave: 'a',
    etiqueta: '2 nov 2026',
    valor: 100,
    texto: '$ 100',
    detalles: [
      { etiqueta: 'Total facturado', valor: '$ 100' },
      { etiqueta: 'Facturas', valor: '2 facturas' },
    ],
  },
  {
    clave: 'b',
    etiqueta: '5 nov 2026',
    valor: -50,
    texto: '-$ 50',
    serie: 'perdida',
    detalles: [{ etiqueta: 'Utilidad bruta (pérdida)', valor: '-$ 50' }],
  },
  {
    clave: 'c',
    etiqueta: '9 nov 2026',
    valor: 200,
    texto: '$ 200',
    detalles: [{ etiqueta: 'Total facturado', valor: '$ 200' }],
  },
];

function renderizarColumnas(datos = DIAS) {
  return render(
    <GraficaColumnas
      titulo="Facturación por día"
      unidad="Pesos"
      encabezadoValor="Total"
      serie="ventas"
      datos={datos}
    />,
  );
}

function columna(nombre: string) {
  return screen.getByRole('button', { name: nombre });
}

function detalle() {
  return screen.getByRole('region', { name: 'Detalle de Facturación por día' });
}

function cifras() {
  const terminos = within(detalle()).queryAllByRole('term');
  const valores = within(detalle()).queryAllByRole('definition');
  return terminos.map(function (termino, indice) {
    return `${termino.textContent}=${valores[indice].textContent}`;
  });
}

describe('GraficaColumnas interactiva', function () {
  it('sin selección muestra la indicación y ninguna columna activa', function () {
    renderizarColumnas();

    expect(detalle()).toHaveTextContent('Pasa el cursor, toca o enfoca un día');
    expect(detalle()).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('group', { name: /elige un día/ })).toBeInTheDocument();
    for (const boton of screen.getAllByRole('button')) {
      expect(boton).toHaveAttribute('aria-pressed', 'false');
      expect(boton).not.toHaveAttribute('data-activo');
    }
  });

  it('al pasar el cursor muestra el detalle de ese día y al salir lo oculta', function () {
    renderizarColumnas();

    fireEvent.mouseEnter(columna('2 nov 2026: $ 100'));

    expect(detalle()).toHaveTextContent('2 nov 2026');
    expect(cifras()).toEqual(['Total facturado=$ 100', 'Facturas=2 facturas']);
    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('data-activo', 'true');

    fireEvent.mouseLeave(screen.getByRole('group', { name: /elige un día/ }));

    expect(cifras()).toEqual([]);
    expect(detalle()).toHaveTextContent('Pasa el cursor');
  });

  it('al tocar fija el detalle, otro toque lo cambia y Cerrar detalle lo quita', async function () {
    const usuario = userEvent.setup();
    renderizarColumnas();

    await usuario.click(columna('5 nov 2026: -$ 50'));

    expect(columna('5 nov 2026: -$ 50')).toHaveAttribute('aria-pressed', 'true');
    expect(cifras()).toEqual(['Utilidad bruta (pérdida)=-$ 50']);
    fireEvent.mouseLeave(screen.getByRole('group', { name: /elige un día/ }));
    expect(cifras()).toEqual(['Utilidad bruta (pérdida)=-$ 50']);

    await usuario.click(columna('9 nov 2026: $ 200'));

    expect(columna('9 nov 2026: $ 200')).toHaveAttribute('aria-pressed', 'true');
    expect(columna('5 nov 2026: -$ 50')).toHaveAttribute('aria-pressed', 'false');
    expect(detalle()).toHaveTextContent('9 nov 2026');

    await usuario.click(within(detalle()).getByRole('button', { name: 'Cerrar detalle' }));

    expect(cifras()).toEqual([]);
    expect(columna('9 nov 2026: $ 200')).toHaveAttribute('aria-pressed', 'false');
    expect(columna('9 nov 2026: $ 200')).toHaveFocus();
  });

  it('tocar de nuevo el punto fijado lo libera', async function () {
    const usuario = userEvent.setup();
    renderizarColumnas();

    await usuario.click(columna('2 nov 2026: $ 100'));
    await usuario.click(columna('2 nov 2026: $ 100'));

    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('aria-pressed', 'false');
    expect(cifras()).toEqual([]);
  });

  it('con teclado tiene una sola parada de tabulación, se mueve con flechas, Inicio y Fin, fija con Enter y cierra con Escape', async function () {
    const usuario = userEvent.setup();
    renderizarColumnas();

    await usuario.tab();
    expect(columna('2 nov 2026: $ 100')).toHaveFocus();
    expect(
      screen.getAllByRole('button').filter(function (boton) {
        return boton.tabIndex === 0;
      }),
    ).toHaveLength(1);
    expect(cifras()).toEqual(['Total facturado=$ 100', 'Facturas=2 facturas']);

    await usuario.keyboard('{ArrowRight}');
    expect(columna('5 nov 2026: -$ 50')).toHaveFocus();
    expect(detalle()).toHaveTextContent('5 nov 2026');

    await usuario.keyboard('{End}');
    expect(columna('9 nov 2026: $ 200')).toHaveFocus();
    await usuario.keyboard('{ArrowRight}');
    expect(columna('9 nov 2026: $ 200')).toHaveFocus();

    await usuario.keyboard('{Home}');
    expect(columna('2 nov 2026: $ 100')).toHaveFocus();
    await usuario.keyboard('{ArrowLeft}');
    expect(columna('2 nov 2026: $ 100')).toHaveFocus();

    await usuario.keyboard('{Enter}');
    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('aria-pressed', 'true');

    await usuario.keyboard('{Escape}');
    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('aria-pressed', 'false');
    expect(cifras()).toEqual([]);
  });

  it('distingue el punto activo atenuando los demás, con transición que respeta el movimiento reducido', function () {
    const { container } = renderizarColumnas();

    fireEvent.focus(columna('9 nov 2026: $ 200'));

    const barras = Array.from(container.querySelectorAll('[data-serie]'));
    expect(
      barras.map(function (barra) {
        return barra.classList.contains('opacity-40');
      }),
    ).toEqual([true, true, false]);
    expect(barras[2]).toHaveClass('outline-2');
    for (const barra of barras) {
      expect(barra).toHaveClass('transition-opacity', 'motion-reduce:transition-none');
    }
    expect(within(detalle()).getByText('9 nov 2026').parentElement?.parentElement).toHaveClass(
      'motion-safe:animate-aparecer',
      'motion-reduce:animate-none',
    );
  });

  it('usa el color de serie de cada dato y lo muestra en la leyenda', function () {
    const { container } = renderizarColumnas();

    expect(container.querySelector('[data-serie="perdida"]')).toHaveClass('bg-peligro');
    expect(screen.getByRole('list', { name: 'Leyenda' })).toHaveTextContent('VentasPérdida');
  });

  it('conserva la tabla accesible equivalente', function () {
    renderizarColumnas();

    expect(
      within(screen.getByRole('table', { name: 'Facturación por día' })).getAllByRole('row'),
    ).toHaveLength(4);
  });

  it('si los datos cambian y el punto fijado ya no existe, el detalle se libera', async function () {
    const usuario = userEvent.setup();
    const { rerender } = renderizarColumnas();
    await usuario.click(columna('5 nov 2026: -$ 50'));

    rerender(
      <GraficaColumnas
        titulo="Facturación por día"
        unidad="Pesos"
        encabezadoValor="Total"
        serie="ventas"
        datos={[DIAS[0]]}
      />,
    );

    expect(cifras()).toEqual([]);
    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('aria-pressed', 'false');
    expect(columna('2 nov 2026: $ 100')).toHaveAttribute('tabindex', '0');
  });
});

describe('GraficaBarras interactiva', function () {
  const PRODUCTOS: DatoBarra[] = [
    {
      clave: '1',
      etiqueta: 'Camiseta',
      detalle: 'Roja',
      valor: 12,
      texto: '12 unidades',
      serie: 'unidades',
      detalles: [
        { etiqueta: 'Variante', valor: 'Roja' },
        { etiqueta: 'Unidades entregadas', valor: '12 unidades' },
        { etiqueta: 'Ventas brutas', valor: '$ 240.000' },
      ],
    },
    {
      clave: '2',
      etiqueta: 'Escoba',
      detalle: 'Sin variante',
      valor: 3,
      texto: '3 unidades',
      serie: 'unidades',
      detalles: [
        { etiqueta: 'Variante', valor: 'Sin variante' },
        { etiqueta: 'Unidades entregadas', valor: '3 unidades' },
        { etiqueta: 'Ventas brutas', valor: '$ 24.000' },
      ],
    },
  ];

  it('cada barra es un botón táctil que muestra y fija el detalle del producto', async function () {
    const usuario = userEvent.setup();
    render(<GraficaBarras titulo="Productos" unidad="Unidades" datos={PRODUCTOS} />);

    const botones = within(screen.getByRole('list', { name: 'Productos' })).getAllByRole('button');
    expect(botones).toHaveLength(2);
    expect(botones[0]).toHaveClass('min-h-control');

    await usuario.click(botones[1]);

    const panel = screen.getByRole('region', { name: 'Detalle de Productos' });
    expect(panel).toHaveTextContent('Escoba');
    expect(
      within(panel)
        .getAllByRole('definition')
        .map(function (valor) {
          return valor.textContent;
        }),
    ).toEqual(['Sin variante', '3 unidades', '$ 24.000']);
    expect(botones[1]).toHaveAttribute('aria-pressed', 'true');
    expect(botones[1]).toHaveClass('bg-primario-suave');

    await usuario.keyboard('{ArrowUp}');
    expect(botones[0]).toHaveFocus();
    expect(panel).toHaveTextContent('Camiseta');
  });

  it('sin detalles la gráfica sigue siendo estática y no muestra panel', function () {
    render(
      <GraficaBarras
        titulo="Composición"
        unidad="Pesos"
        datos={[{ clave: 'v', etiqueta: 'Ventas', valor: 10, texto: '$ 10', serie: 'ventas' }]}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
