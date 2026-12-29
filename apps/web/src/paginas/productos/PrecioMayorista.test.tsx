import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { guardarPrecioMayorista, obtenerPrecioMayorista } from '../../api/mayorista';
import { ESCOBA } from '../../pruebas/inventario';
import { PrecioMayorista } from './PrecioMayorista';

vi.mock('../../api/mayorista', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mayorista')>();
  return { ...original, guardarPrecioMayorista: vi.fn(), obtenerPrecioMayorista: vi.fn() };
});

const guardar = vi.mocked(guardarPrecioMayorista);

function renderizar(precioMayorista: number | null, descuentoGeneral: number | null) {
  vi.mocked(obtenerPrecioMayorista).mockResolvedValue({ precioMayorista, descuentoGeneral });
  guardar.mockImplementation(async function (_id, nuevo) {
    return { precioMayorista: nuevo, descuentoGeneral };
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <PrecioMayorista producto={{ ...ESCOBA, precioVigente: 9900, descuentoPorcentaje: null }} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function vista(): string {
  return (
    screen.getByRole('region', { name: 'Vista previa del precio mayorista' }).textContent ?? ''
  ).replace(/\s/g, ' ');
}

describe('PrecioMayorista', function () {
  beforeEach(function () {
    vi.clearAllMocks();
  });

  it('sin precio propio usa el descuento general', async function () {
    renderizar(null, 10);

    expect(await screen.findByLabelText('Precio mayorista (opcional)')).toHaveValue('');
    expect(vista()).toContain('Precio mayorista$ 8.910');
    expect(vista()).toContain('Descuento general de 10 %');
  });

  it('el precio propio reemplaza el descuento general y se puede quitar', async function () {
    const usuario = userEvent.setup();
    renderizar(null, 10);

    await usuario.type(await screen.findByLabelText('Precio mayorista (opcional)'), '7.500');
    expect(vista()).toContain('Precio mayorista$ 7.500');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio mayorista' }));
    expect(await screen.findByText('Precio mayorista guardado')).toBeInTheDocument();
    expect(guardar).toHaveBeenLastCalledWith(ESCOBA.id, 7500);

    await usuario.click(screen.getByRole('button', { name: 'Quitar precio mayorista' }));
    expect(await screen.findByText('Producto sin precio mayorista propio')).toBeInTheDocument();
    expect(guardar).toHaveBeenLastCalledWith(ESCOBA.id, null);
    expect(vista()).toContain('Precio mayorista$ 8.910');
  });

  it('avisa si supera el precio al público, que es el que se cobrará', async function () {
    const usuario = userEvent.setup();
    renderizar(null, null);

    await usuario.type(await screen.findByLabelText('Precio mayorista (opcional)'), '12000');

    expect(screen.getByText(/Es mayor que el precio al público/)).toBeInTheDocument();
    expect(vista()).toContain('Precio mayorista$ 9.900');
  });

  it('no envía un valor que no entiende', async function () {
    const usuario = userEvent.setup();
    renderizar(null, null);

    await usuario.type(await screen.findByLabelText('Precio mayorista (opcional)'), 'barato');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio mayorista' }));

    expect(screen.getByText(/Escribe un monto válido/)).toBeInTheDocument();
    expect(guardar).not.toHaveBeenCalled();
  });
});
