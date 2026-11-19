import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProductoDetalle, ProductoDetalleConCostos } from '@almacenity/tipos';
import { calcularPrecioFinal } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { actualizarProducto } from '../../api/inventario';
import { ESCOBA } from '../../pruebas/inventario';
import { DescuentoProducto } from './DescuentoProducto';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, actualizarProducto: vi.fn() };
});

const actualizarSimulado = vi.mocked(actualizarProducto);

function conDescuento(descuentoPorcentaje: number | null): ProductoDetalleConCostos {
  return {
    ...ESCOBA,
    descuentoPorcentaje,
    precioFinal: calcularPrecioFinal(ESCOBA.precioVigente as number, descuentoPorcentaje),
  };
}

function renderizar(producto: ProductoDetalle, editable = true) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <DescuentoProducto producto={producto} editable={editable} />
    </QueryClientProvider>,
  );
}

function campo() {
  return screen.getByLabelText('Descuento (opcional)');
}

function vista() {
  return (
    screen.getByRole('region', { name: 'Vista previa del precio' }).textContent ?? ''
  ).replace(/\s/g, ' ');
}

describe('DescuentoProducto', function () {
  beforeEach(function () {
    actualizarSimulado.mockReset();
    actualizarSimulado.mockImplementation(function (_id, solicitud) {
      return Promise.resolve(conDescuento(solicitud.descuentoPorcentaje ?? null));
    });
  });

  it('muestra el descuento actual y su vista previa; sin cambios no permite guardar', function () {
    renderizar(conDescuento(10));

    expect(campo()).toHaveValue('10');
    expect(vista()).toContain('Precio normal$ 9.900');
    expect(vista()).toContain('Descuento10 %');
    expect(vista()).toContain('Precio final$ 8.910');
    expect(screen.getByRole('button', { name: 'Guardar descuento' })).toBeDisabled();
  });

  it('cambia el descuento y actualiza la vista previa antes de guardar', async function () {
    const usuario = userEvent.setup();
    renderizar(conDescuento(10));

    await usuario.clear(campo());
    await usuario.type(campo(), '33,33');
    expect(vista()).toContain('Precio final$ 6.600,33');
    await usuario.click(screen.getByRole('button', { name: 'Guardar descuento' }));

    expect(await screen.findByText('Descuento guardado')).toBeInTheDocument();
    expect(actualizarSimulado).toHaveBeenCalledWith(ESCOBA.id, { descuentoPorcentaje: 33.33 });
  });

  it('dejarlo en 0 se guarda como 0 y equivale a sin descuento', async function () {
    const usuario = userEvent.setup();
    renderizar(conDescuento(10));

    await usuario.clear(campo());
    await usuario.type(campo(), '0');
    expect(vista()).toContain('DescuentoSin descuento');
    await usuario.click(screen.getByRole('button', { name: 'Guardar descuento' }));

    expect(await screen.findByText('Producto sin descuento')).toBeInTheDocument();
    expect(actualizarSimulado).toHaveBeenCalledWith(ESCOBA.id, { descuentoPorcentaje: 0 });
  });

  it('"Quitar descuento" envía null y vacía el campo', async function () {
    const usuario = userEvent.setup();
    renderizar(conDescuento(15));

    await usuario.click(screen.getByRole('button', { name: 'Quitar descuento' }));

    expect(await screen.findByText('Producto sin descuento')).toBeInTheDocument();
    expect(actualizarSimulado).toHaveBeenCalledWith(ESCOBA.id, { descuentoPorcentaje: null });
    expect(campo()).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Quitar descuento' })).not.toBeInTheDocument();
  });

  it('vaciar el campo también quita el descuento al guardar', async function () {
    const usuario = userEvent.setup();
    renderizar(conDescuento(15));

    await usuario.clear(campo());
    await usuario.click(screen.getByRole('button', { name: 'Guardar descuento' }));

    expect(await screen.findByText('Producto sin descuento')).toBeInTheDocument();
    expect(actualizarSimulado).toHaveBeenCalledWith(ESCOBA.id, { descuentoPorcentaje: null });
  });

  it('un porcentaje inválido muestra el error y no envía', async function () {
    const usuario = userEvent.setup();
    renderizar(conDescuento(null));

    await usuario.type(campo(), '150');
    await usuario.click(screen.getByRole('button', { name: 'Guardar descuento' }));

    expect(
      screen.getByText(
        'Escribe un porcentaje entre 0 y 100, con máximo 2 decimales, por ejemplo 15 o 12,5',
      ),
    ).toBeInTheDocument();
    expect(actualizarSimulado).not.toHaveBeenCalled();
  });

  it('muestra el error de la api', async function () {
    const usuario = userEvent.setup();
    actualizarSimulado.mockRejectedValue(
      new ErrorApi(400, ['El descuento debe estar entre 0 y 100']),
    );
    renderizar(conDescuento(null));

    await usuario.type(campo(), '20');
    await usuario.click(screen.getByRole('button', { name: 'Guardar descuento' }));

    expect(await screen.findByText('El descuento debe estar entre 0 y 100')).toBeInTheDocument();
  });

  it('sin permiso de gestión solo muestra el precio con descuento', function () {
    renderizar(conDescuento(25), false);

    expect(screen.queryByLabelText('Descuento (opcional)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const lectura = screen.getByRole('region', { name: 'Precio con descuento' });
    expect((lectura.textContent ?? '').replace(/\s/g, ' ')).toContain('Precio final$ 7.425');
    expect(within(lectura).getByText('25 %')).toBeInTheDocument();
  });
});
