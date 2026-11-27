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
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';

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
  descuentoPorcentaje: null,
  precioFinal: 22000,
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
  descuentoPorcentaje: null,
  precioFinal: null,
  activo: false,
  stockDisponibleTotal: 10,
  bajoMinimo: false,
  fotoPrincipal: null,
};

const SESION_ENCARGADA = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});
const SESION_EMPACADOR = crearSesion({
  usuario: { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' },
});

function renderizar(ruta = '/productos', sesion: ValorSesion = SESION_ENCARGADA) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/productos', Component: PaginaProductos }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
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

  it('con descuento muestra el precio final y el porcentaje', async function () {
    listarProductosSimulado.mockResolvedValue([
      { ...TOALLA, descuentoPorcentaje: 12.5, precioFinal: 19250 },
    ]);
    renderizar();

    const tabla = await screen.findByRole('table');
    const [, fila] = within(tabla).getAllByRole('row');
    expect(normalizar(fila.textContent ?? '')).toContain('$ 19.250 (-12,5 %)');
    expect(normalizar(fila.textContent ?? '')).not.toContain('$ 22.000');
  });

  it('con 0 % muestra el precio normal sin porcentaje', async function () {
    listarProductosSimulado.mockResolvedValue([{ ...TOALLA, descuentoPorcentaje: 0 }]);
    renderizar();

    const tabla = await screen.findByRole('table');
    const [, fila] = within(tabla).getAllByRole('row');
    expect(normalizar(fila.textContent ?? '')).toContain('$ 22.000');
    expect(normalizar(fila.textContent ?? '')).not.toContain('%');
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

  it('con productos.gestionar muestra el botón Nuevo producto', async function () {
    renderizar();

    expect(await screen.findByRole('link', { name: 'Nuevo producto' })).toHaveAttribute(
      'href',
      '/productos/nuevo',
    );
  });

  it('un empacador con productos.ver ve la lista sin el botón Nuevo producto', async function () {
    renderizar('/productos', SESION_EMPACADOR);

    expect(await screen.findAllByText('Toalla de baño')).not.toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Productos' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nuevo producto' })).not.toBeInTheDocument();
  });
});
