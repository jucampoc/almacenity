import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ProductoResumen } from '@almacenity/tipos';
import { listarCategorias, listarProductos } from '../../api/inventario';
import { PaginaProductos } from './PaginaProductos';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarProductos: vi.fn(), listarCategorias: vi.fn() };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const SESION = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});

function crearProductos(cantidad: number): ProductoResumen[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    const numero = indice + 1;
    return {
      id: numero,
      codigo: `P-${String(numero).padStart(3, '0')}`,
      nombre: `Producto ${String(numero).padStart(3, '0')}`,
      categoria: crearCategoriaDePrueba(3, 'Hogar'),
      ubicacion: null,
      precioVigente: 1000,
      descuentoPorcentaje: null,
      precioFinal: 1000,
      manejaVariantes: false,
      activo: true,
      stockDisponibleTotal: numero,
      bajoMinimo: false,
      fotoPrincipal: null,
    };
  });
}

function renderizar(ruta = '/productos') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/productos', Component: PaginaProductos }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={SESION}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

function nombresEnTabla() {
  return within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map(function (fila) {
      return within(fila).getByRole('link').textContent;
    });
}

function nombresEnLista() {
  return within(screen.getByRole('list'))
    .getAllByRole('listitem')
    .map(function (item) {
      return within(item)
        .getByRole('link')
        .textContent?.match(/Producto \d{3}/)?.[0];
    });
}

function controles() {
  return screen.queryByRole('navigation', { name: 'Páginas de productos' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

function nombres(desde: number, hasta: number) {
  return crearProductos(hasta)
    .slice(desde - 1)
    .map(function (producto) {
      return producto.nombre;
    });
}

describe('PaginaProductos: paginación', function () {
  beforeEach(function () {
    listarProductosSimulado.mockReset();
    vi.mocked(listarCategorias).mockReset();
    vi.mocked(listarCategorias).mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('sin productos conserva el estado vacío y no muestra controles', async function () {
    listarProductosSimulado.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText('No hay productos que coincidan')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 1 producto lo muestra sin controles de paginación', async function () {
    listarProductosSimulado.mockResolvedValue(crearProductos(1));
    renderizar();

    await screen.findByRole('table');
    expect(nombresEnTabla()).toEqual(['Producto 001']);
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 20 productos los muestra todos en una sola página', async function () {
    listarProductosSimulado.mockResolvedValue(crearProductos(20));
    renderizar();

    await screen.findByRole('table');
    expect(nombresEnTabla()).toEqual(nombres(1, 20));
    expect(nombresEnLista()).toEqual(nombres(1, 20));
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 21 productos muestra 20 y en la última página solo el restante', async function () {
    const usuario = userEvent.setup();
    listarProductosSimulado.mockResolvedValue(crearProductos(21));
    renderizar();

    await screen.findByRole('table');
    expect(nombresEnTabla()).toEqual(nombres(1, 20));
    expect(controles()).toHaveTextContent('Página 1 de 2');
    expect(boton('Página anterior')).toBeDisabled();
    expect(boton('Página siguiente')).toBeEnabled();

    await usuario.click(boton('Página siguiente'));

    expect(nombresEnTabla()).toEqual(['Producto 021']);
    expect(nombresEnLista()).toEqual(['Producto 021']);
    expect(controles()).toHaveTextContent('Página 2 de 2');
    expect(boton('Página siguiente')).toBeDisabled();
    expect(boton('Página anterior')).toBeEnabled();

    await usuario.click(boton('Página anterior'));

    expect(nombresEnTabla()).toEqual(nombres(1, 20));
    expect(controles()).toHaveTextContent('Página 1 de 2');
  });

  it('con más productos recorre todas las páginas sin pasar de 20 y conservando el orden', async function () {
    const usuario = userEvent.setup();
    const productos = crearProductos(47).reverse();
    listarProductosSimulado.mockResolvedValue(productos);
    renderizar();

    await screen.findByRole('table');
    const vistos: (string | null)[] = [];
    const tamanos: number[] = [];
    for (let pagina = 1; pagina <= 3; pagina += 1) {
      expect(controles()).toHaveTextContent(`Página ${pagina} de 3`);
      tamanos.push(nombresEnTabla().length);
      vistos.push(...nombresEnTabla());
      if (pagina < 3) {
        await usuario.click(boton('Página siguiente'));
      }
    }

    expect(tamanos).toEqual([20, 20, 7]);
    expect(vistos).toEqual(
      productos.map(function (producto) {
        return producto.nombre;
      }),
    );
    expect(boton('Página siguiente')).toBeDisabled();
  });

  it('los controles son accesibles y anuncian la página actual', async function () {
    listarProductosSimulado.mockResolvedValue(crearProductos(25));
    renderizar();

    await screen.findByRole('table');
    expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
      'aria-live',
      'polite',
    );
    expect(boton('Página siguiente')).toHaveClass('min-h-control');
  });

  it('al cambiar un filtro vuelve a la primera página', async function () {
    const usuario = userEvent.setup();
    listarProductosSimulado.mockResolvedValue(crearProductos(45));
    renderizar();
    await screen.findByRole('option', { name: 'Hogar' });
    await screen.findByRole('table');
    await usuario.click(boton('Página siguiente'));
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 3 de 3');

    await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Hogar');

    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ categoriaId: 3, activo: true });
    });
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    expect(nombresEnTabla()[0]).toBe('Producto 001');
    expect(boton('Página anterior')).toBeDisabled();

    await usuario.click(boton('Página siguiente'));
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'todos');

    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
  });

  it('al cambiar la búsqueda vuelve a la primera página', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    listarProductosSimulado.mockResolvedValue(crearProductos(45));
    renderizar();
    await screen.findByRole('table');
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 2 de 3');

    await usuario.type(screen.getByLabelText('Buscar'), 'pro');
    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenLastCalledWith({ busqueda: 'pro', activo: true });
    });
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    expect(nombresEnTabla()[0]).toBe('Producto 001');
  });

  it('si al recargar con los mismos filtros hay menos productos, se ajusta a la última página', async function () {
    const usuario = userEvent.setup();
    listarProductosSimulado.mockResolvedValue(crearProductos(45));
    renderizar();
    await screen.findByRole('table');
    await usuario.click(boton('Página siguiente'));
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 3 de 3');
    listarProductosSimulado.mockResolvedValue(crearProductos(25));

    act(function () {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(nombresEnTabla()).toEqual(nombres(21, 25));
    act(function () {
      focusManager.setFocused(undefined);
    });
  });
});
