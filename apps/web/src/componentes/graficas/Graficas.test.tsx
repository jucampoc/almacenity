import { render, screen, within } from '@testing-library/react';
import { GraficaBarras, type DatoBarra } from './GraficaBarras';
import { GraficaColumnas } from './GraficaColumnas';

const BARRAS: DatoBarra[] = [
  { clave: 'a', etiqueta: 'Ventas brutas', valor: 200, texto: '$ 200', serie: 'ventas' },
  { clave: 'b', etiqueta: 'Costo vendido', valor: 50, texto: '$ 50', serie: 'costos' },
  {
    clave: 'c',
    etiqueta: 'Utilidad bruta (pérdida)',
    detalle: 'del período',
    valor: -100,
    texto: '-$ 100',
    serie: 'perdida',
  },
];

function anchos(contenedor: HTMLElement) {
  return Array.from(contenedor.querySelectorAll<HTMLElement>('[data-serie]')).map(function (barra) {
    return barra.style.width;
  });
}

describe('GraficaBarras', function () {
  it('tiene título, unidad, leyenda por serie y cada valor escrito junto a su etiqueta', function () {
    render(<GraficaBarras titulo="Ventas, costo y utilidad" unidad="Pesos (COP)" datos={BARRAS} />);

    const figura = screen.getByRole('figure', { name: 'Ventas, costo y utilidad' });
    expect(within(figura).getByText('Pesos (COP)')).toBeInTheDocument();
    expect(
      within(within(figura).getByRole('list', { name: 'Leyenda' }))
        .getAllByRole('listitem')
        .map(function (item) {
          return item.textContent;
        }),
    ).toEqual(['Ventas', 'Costo', 'Pérdida']);
    expect(
      within(within(figura).getByRole('list', { name: 'Ventas, costo y utilidad' }))
        .getAllByRole('listitem')
        .map(function (item) {
          return item.getAttribute('aria-label');
        }),
    ).toEqual([
      'Ventas brutas: $ 200',
      'Costo vendido: $ 50',
      'Utilidad bruta (pérdida), del período: -$ 100',
    ]);
  });

  it('escala las barras por valor absoluto respecto al mayor, sin depender solo del color', function () {
    const { container } = render(
      <GraficaBarras titulo="Composición" unidad="Pesos" datos={BARRAS} />,
    );

    expect(anchos(container)).toEqual(['100%', '25%', '50%']);
    expect(container.querySelector('[data-serie="perdida"]')).toHaveClass('bg-peligro');
    expect(screen.getByText('-$ 100')).toBeInTheDocument();
  });

  it('con todos los valores en cero dibuja barras vacías', function () {
    const { container } = render(
      <GraficaBarras
        titulo="Vacía"
        unidad="Unidades"
        datos={[{ clave: 'x', etiqueta: 'X', valor: 0, texto: '0', serie: 'unidades' }]}
      />,
    );

    expect(anchos(container)).toEqual(['0%']);
  });

  it('anima las barras solo si el usuario no pidió movimiento reducido', function () {
    const { container } = render(<GraficaBarras titulo="T" unidad="U" datos={BARRAS} />);

    for (const barra of container.querySelectorAll('[data-serie]')) {
      expect(barra).toHaveClass('motion-safe:animate-crecer-barra', 'motion-reduce:animate-none');
      expect(barra.parentElement).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('usa los colores fijos de cada concepto', function () {
    const { container } = render(<GraficaBarras titulo="T" unidad="U" datos={BARRAS} />);

    expect(container.querySelector('[data-serie="ventas"]')).toHaveClass('bg-primario');
    expect(container.querySelector('[data-serie="costos"]')).toHaveClass('bg-advertencia');
  });
});

describe('GraficaColumnas', function () {
  const DIAS = [
    { clave: '2026-11-02', etiqueta: '2 nov 2026', valor: 1000, texto: '$ 1.000' },
    { clave: '2026-11-05', etiqueta: '5 nov 2026', valor: 4000, texto: '$ 4.000' },
    { clave: '2026-11-09', etiqueta: '9 nov 2026', valor: 2000, texto: '$ 2.000' },
  ];

  function renderizar() {
    return render(
      <GraficaColumnas
        titulo="Facturación por día"
        unidad="Pesos (COP) por día"
        encabezadoValor="Total facturado"
        serie="ventas"
        datos={DIAS}
      />,
    );
  }

  it('expone los datos en una tabla accesible con fechas y valores en orden', function () {
    renderizar();

    const tabla = screen.getByRole('table', { name: 'Facturación por día' });
    expect(tabla).not.toHaveClass('sr-only');
    expect(tabla.parentElement?.tagName).toBe('DIV');
    expect(tabla.parentElement).toHaveClass('sr-only');
    expect(tabla.closest('figure')).toHaveClass('relative');
    expect(
      within(tabla)
        .getAllByRole('row')
        .map(function (fila) {
          return fila.textContent;
        }),
    ).toEqual([
      'DíaTotal facturado',
      '2 nov 2026$ 1.000',
      '5 nov 2026$ 4.000',
      '9 nov 2026$ 2.000',
    ]);
  });

  it('muestra leyenda, primer y último día en el eje y el día más alto con su valor', function () {
    const { container } = renderizar();

    const figura = screen.getByRole('figure');
    expect(within(figura).getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Ventas');
    expect(figura).toHaveTextContent('Día más alto: 5 nov 2026 · $ 4.000');
    const eje = container.querySelector('[aria-hidden="true"] > div:last-child');
    expect(eje?.textContent).toBe('2 nov 20269 nov 2026');
  });

  it('dibuja columnas proporcionales y animadas solo sin movimiento reducido', function () {
    const { container } = renderizar();

    const columnas = Array.from(container.querySelectorAll<HTMLElement>('[data-serie="ventas"]'));
    expect(
      columnas.map(function (columna) {
        return columna.style.height;
      }),
    ).toEqual(['25%', '100%', '50%']);
    for (const columna of columnas) {
      expect(columna).toHaveClass(
        'bg-primario',
        'motion-safe:animate-crecer-columna',
        'motion-reduce:animate-none',
      );
    }
  });
});
