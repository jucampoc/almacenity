import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ProductoResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarCategorias, listarProductos } from '../../api/inventario';
import { formatearPesos } from '../../utilidades/formato';
import { PaginaProductos } from './PaginaProductos';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarProductos: vi.fn(), listarCategorias: vi.fn() };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const listarCategoriasSimulado = vi.mocked(listarCategorias);

const TOALLA: ProductoResumen = {
  id: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  categoria: crearCategoriaDePrueba(3, 'Hogar'),
  ubicacion: { id: 3, cuarto: 'Cuarto 2', caja: 'Caja 1' },
  precioVigente: 22000,
  manejaVariantes: true,
  activo: true,
  stockDisponibleTotal: 45,
  bajoMinimo: true,
  fotoPrincipal: { url: '/api/archivos/a.webp', urlMiniatura: '/api/archivos/a-miniatura.webp' },
};

const CORTINA: ProductoResumen = {
  ...TOALLA,
  id: 6,
  codigo: 'P-006',
  nombre: 'Cortina de baño',
  ubicacion: null,
  precioVigente: null,
  activo: false,
  stockDisponibleTotal: 10,
  bajoMinimo: false,
  fotoPrincipal: null,
};

function renderizar(ruta = '/productos') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/productos', Component: PaginaProductos }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return enrutador;
}

function normalizar(texto: string): string {
  return texto.replace(/\s/g, ' ');
}

describe('PaginaProductos', function () {
  beforeEach(function () {
    listarProductosSimulado.mockReset();
    listarCategoriasSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue([TOALLA, CORTINA]);
    listarCategoriasSimulado.mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('muestra precio, disponible, ubicación y etiquetas', async function () {
    renderizar();

    const tabla = await screen.findByRole('table');
    const [, filaToalla, filaCortina] = within(tabla).getAllByRole('row');
    expect(normalizar(filaToalla.textContent ?? '')).toContain(normalizar(formatearPesos(22000)));
    expect(normalizar(formatearPesos(22000))).toBe('$ 22.000');
    expect(within(filaToalla).getByText('45')).toBeInTheDocument();
    expect(within(filaToalla).getByText('Cuarto 2 · Caja 1')).toBeInTheDocument();
    expect(within(filaToalla).getByText('Bajo mínimo')).toBeInTheDocument();
    expect(within(filaToalla).getByRole('link', { name: 'Toalla de baño' })).toHaveAttribute(
      'href',
      '/productos/7',
    );
    expect(within(filaCortina).getByText('Sin precio')).toBeInTheDocument();
    expect(within(filaCortina).getByText('Sin ubicación')).toBeInTheDocument();
    expect(within(filaCortina).getByText('Inactivo')).toBeInTheDocument();
    expect(within(filaCortina).queryByText('Bajo mínimo')).not.toBeInTheDocument();
  });

  it('muestra la miniatura cuando hay foto y el recuadro cuando no', async function () {
    renderizar();

    const tabla = await screen.findByRole('table');
    const miniatura = within(tabla).getByRole('img', { name: 'Toalla de baño' });
    expect(miniatura).toHaveAttribute('src', '/api/archivos/a-miniatura.webp');
    expect(miniatura).toHaveAttribute('loading', 'lazy');
    expect(within(tabla).getByRole('img', { name: 'Cortina de baño sin foto' }).tagName).toBe(
      'DIV',
    );
  });

  it('por defecto consulta solo los activos', async function () {
    renderizar();

    await screen.findByRole('table');

    expect(listarProductosSimulado).toHaveBeenCalledWith({ activo: true });
    expect(screen.getByLabelText('Estado')).toHaveValue('activos');
  });

  it('la búsqueda consulta tras la espera y actualiza la URL', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const enrutador = renderizar();
    await screen.findByRole('table');

    await usuario.type(screen.getByLabelText('Buscar'), 'toa');
    expect(listarProductosSimulado).not.toHaveBeenCalledWith({ busqueda: 't', activo: true });

    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ busqueda: 'toa', activo: true });
    });
    expect(enrutador.state.location.search).toBe('?busqueda=toa');
  });

  it('los filtros de categoría y estado actualizan la URL y la consulta', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizar();
    await screen.findByRole('option', { name: 'Hogar' });

    await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Hogar');
    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ categoriaId: 3, activo: true });
    });
    expect(enrutador.state.location.search).toBe('?categoria=3');

    await usuario.selectOptions(screen.getByLabelText('Estado'), 'inactivos');
    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ categoriaId: 3, activo: false });
    });
    expect(enrutador.state.location.search).toBe('?categoria=3&estado=inactivos');

    await usuario.selectOptions(screen.getByLabelText('Estado'), 'todos');
    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ categoriaId: 3 });
    });
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    listarProductosSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Fallo del servidor']));
    renderizar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Fallo del servidor');
    await userEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('muestra el estado vacío', async function () {
    listarProductosSimulado.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText('No hay productos que coincidan')).toBeInTheDocument();
  });
});
