import { render, screen } from '@testing-library/react';
import { calcularPrecioFinal } from '@almacenity/tipos';
import { PrecioConDescuento } from './PrecioConDescuento';
import { VistaPreviaDescuento } from './VistaPreviaDescuento';

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

describe('PrecioConDescuento', function () {
  it('sin descuento muestra solo el precio, sin tachado ni etiqueta', function () {
    const { container } = render(
      <PrecioConDescuento precio={9900} precioNormal={9900} descuentoPorcentaje={null} />,
    );

    expect(normalizar(container.textContent)).toBe('$ 9.900');
    expect(container.querySelector('s')).toBeNull();
  });

  it('con 0 % conserva la presentación sin descuento', function () {
    const { container } = render(
      <PrecioConDescuento precio={9900} precioNormal={9900} descuentoPorcentaje={0} />,
    );

    expect(container.querySelector('s')).toBeNull();
  });

  it('con descuento muestra el final como principal, el normal tachado y el porcentaje', function () {
    const { container } = render(
      <PrecioConDescuento
        precio={8662.5}
        precioNormal={9900}
        descuentoPorcentaje={12.5}
        tamano="detalle"
      />,
    );

    const principal = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(normalizar(principal.textContent)).toBe('$ 8.662,5');
    expect(principal).toHaveClass('text-titulo-grande');
    expect(normalizar(container.querySelector('s')?.textContent ?? '')).toBe('$ 9.900');
    expect(normalizar(screen.getByText(/12,5 %/).textContent)).toBe('Descuento de -12,5 %');
    expect(screen.getByText('Antes')).toHaveClass('sr-only');
  });
});

describe('VistaPreviaDescuento', function () {
  it('calcula el final con la misma regla que la api', function () {
    render(<VistaPreviaDescuento precioNormal={9999.99} porcentaje={33.33} />);

    const texto = normalizar(
      screen.getByRole('region', { name: 'Vista previa del precio' }).textContent,
    );
    expect(calcularPrecioFinal(9999.99, 33.33)).toBe(6666.99);
    expect(texto).toContain('Precio final$ 6.666,99');
    expect(texto).toContain('Descuento33,33 %');
  });

  it('redondea a dos decimales con la mitad hacia arriba, como la api', function () {
    render(<VistaPreviaDescuento precioNormal={9999} porcentaje={12.5} />);

    expect(normalizar(screen.getByRole('region').textContent)).toContain('Precio final$ 8.749,13');
  });

  it('100 % deja el precio final en 0 y sin precio lo indica', function () {
    const { rerender } = render(<VistaPreviaDescuento precioNormal={9900} porcentaje={100} />);
    expect(normalizar(screen.getByRole('region').textContent)).toContain('Precio final$ 0');

    rerender(<VistaPreviaDescuento precioNormal={null} porcentaje={10} />);
    expect(normalizar(screen.getByRole('region').textContent)).toContain('Precio finalSin precio');
  });
});
