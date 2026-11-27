import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ProductoResumen } from '@almacenity/tipos';
import { asignarUbicacion, listarProductos, listarUbicaciones } from '../../api/inventario';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaUbicaciones } from './PaginaUbicaciones';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    listarUbicaciones: vi.fn(),
    asignarUbicacion: vi.fn(),
  };
});

const listarProductosSimulado = vi.mocked(listarProductos);

function crearProductos(cantidad: number): ProductoResumen[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    const numero = indice + 1;
    return {
      id: numero,
      codigo: `P-${String(numero).padStart(3, '0')}`,
      nombre: `Producto ${String(numero).padStart(2, '0')}`,
      categoria: crearCategoriaDePrueba(1, 'Aseo'),
      ubicacion: null,
      precioVigente: 1000,
      descuentoPorcentaje: null,
      precioFinal: 1000,
      manejaVariantes: false,
      activo: true,
      stockDisponibleTotal: 1,
      bajoMinimo: false,
      fotoPrincipal: null,
    };
  });
}

function nombres(desde: number, hasta: number) {
  return crearProductos(hasta)
    .slice(desde - 1)
    .map(function (producto) {
      return producto.nombre;
    });
}

const SESION_ENCARGADA = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});

function renderizar(ruta = '/ubicaciones') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/ubicaciones', Component: PaginaUbicaciones }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={SESION_ENCARGADA}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

function lista() {
  return screen.getByRole('list', { name: 'Productos sin ubicación' });
}

function visibles() {
  return within(lista())
    .getAllByRole('listitem')
    .map(function (tarjeta) {
      return tarjeta.getAttribute('aria-label');
    });
}

function controles() {
  return screen.queryByRole('navigation', { name: 'Páginas de productos sin ubicación' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

async function abrir(cantidad: number) {
  listarProductosSimulado.mockResolvedValue(crearProductos(cantidad));
  renderizar();
  await screen.findByRole('list', { name: 'Productos sin ubicación' });
}

describe('PaginaUbicaciones: paginación de "Sin ubicación"', function () {
  beforeEach(function () {
    listarProductosSimulado.mockReset();
    vi.mocked(listarUbicaciones).mockResolvedValue([]);
    vi.mocked(asignarUbicacion).mockReset();
  });

  it('sin productos conserva el estado vacío y no muestra controles', async function () {
    listarProductosSimulado.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText('Todos los productos tienen ubicación')).toBeInTheDocument();
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 1 producto lo muestra sin controles', async function () {
    await abrir(1);

    expect(visibles()).toEqual(['Producto 01']);
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 9 productos los muestra todos sin controles', async function () {
    await abrir(9);

    expect(visibles()).toEqual(nombres(1, 9));
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 10 productos muestra 9, avanza al restante, retrocede y deshabilita los extremos', async function () {
    const usuario = userEvent.setup();
    await abrir(10);

    expect(visibles()).toEqual(nombres(1, 9));
    expect(controles()).toHaveTextContent('Página 1 de 2');
    expect(boton('Página anterior')).toBeDisabled();
    expect(boton('Página siguiente')).toBeEnabled();
    expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    await usuario.click(boton('Página siguiente'));

    expect(visibles()).toEqual(['Producto 10']);
    expect(boton('Página siguiente')).toBeDisabled();
    expect(boton('Página anterior')).toBeEnabled();

    await usuario.click(boton('Página anterior'));

    expect(visibles()).toEqual(nombres(1, 9));
  });

  it('con más productos nunca muestra más de 9 tarjetas y conserva el orden', async function () {
    const usuario = userEvent.setup();
    const productos = crearProductos(23).reverse();
    listarProductosSimulado.mockResolvedValue(productos);
    renderizar();
    await screen.findByRole('list', { name: 'Productos sin ubicación' });

    const vistos: (string | null)[] = [];
    const tamanos: number[] = [];
    for (let pagina = 1; pagina <= 3; pagina += 1) {
      expect(controles()).toHaveTextContent(`Página ${pagina} de 3`);
      tamanos.push(visibles().length);
      vistos.push(...visibles());
      if (pagina < 3) {
        await usuario.click(boton('Página siguiente'));
      }
    }

    expect(tamanos).toEqual([9, 9, 5]);
    expect(Math.max(...tamanos)).toBeLessThanOrEqual(9);
    expect(vistos).toEqual(
      productos.map(function (producto) {
        return producto.nombre;
      }),
    );
  });

  it('si al asignar ubicación la lista se reduce, se ajusta a la última página disponible', async function () {
    const usuario = userEvent.setup();
    await abrir(10);
    await usuario.click(boton('Página siguiente'));
    vi.mocked(asignarUbicacion).mockResolvedValue({
      ...crearProductos(10)[9],
      ubicacion: { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1' },
    });
    listarProductosSimulado.mockResolvedValue(crearProductos(9));

    await usuario.click(screen.getByRole('button', { name: 'Asignar ubicación' }));
    await usuario.type(screen.getByLabelText('Cuarto'), 'Cuarto 1');
    await usuario.type(screen.getByLabelText('Caja'), 'Caja 1');
    await usuario.click(screen.getByRole('button', { name: 'Guardar ubicación' }));

    await waitFor(function () {
      expect(visibles()).toEqual(nombres(1, 9));
    });
    expect(controles()).not.toBeInTheDocument();
  });

  it('la cuadrícula usa 1, 2 y 3 columnas y aprovecha todo el ancho de la página', async function () {
    await abrir(4);

    expect(lista()).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
    const pagina = screen.getByRole('heading', { level: 1, name: 'Ubicaciones' })
      .parentElement as HTMLElement;
    expect(pagina.className).not.toMatch(/max-w-/);
  });

  it('las tarjetas ocupan la altura de su fila sin alturas fijas y dejan la acción al pie', async function () {
    await abrir(2);

    const tarjeta = within(lista()).getAllByRole('listitem')[0];
    expect(tarjeta).toHaveClass('flex', 'flex-col', 'h-full', 'min-w-0');
    expect(tarjeta.className).not.toMatch(/\bmin-h-|\bh-\d|\bh-\[/);
    expect(
      within(tarjeta).getByRole('button', { name: 'Asignar ubicación' }).parentElement,
    ).toHaveClass('mt-auto');
  });

  describe('distribución de las otras vistas', function () {
    function pagina() {
      return screen.getByRole('heading', { level: 1, name: 'Ubicaciones' })
        .parentElement as HTMLElement;
    }

    it('"Buscar" limita el ancho del campo y muestra todos los resultados en cuadrícula, sin paginación', async function () {
      listarProductosSimulado.mockResolvedValue(crearProductos(12));
      renderizar('/ubicaciones?vista=buscar&busqueda=pro');

      const resultados = await screen.findByRole('list', { name: 'Resultados de la búsqueda' });
      expect(resultados).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
      expect(within(resultados).getAllByRole('listitem')).toHaveLength(12);
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      const tarjeta = within(resultados).getAllByRole('listitem')[0];
      expect(tarjeta).toHaveClass('h-full', 'min-w-0');
      expect(
        within(tarjeta).getByRole('button', { name: 'Asignar ubicación' }).parentElement,
      ).toHaveClass('mt-auto');
      expect(screen.getByLabelText('Buscar producto').parentElement).toHaveClass(
        'w-full',
        'sm:max-w-xl',
      );
      expect(pagina().className).not.toMatch(/max-w-/);
    });

    it('"Buscar" sin texto conserva su estado vacío', async function () {
      renderizar('/ubicaciones?vista=buscar');

      expect(
        await screen.findByText('Escribe el nombre o el código de un producto.'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('list', { name: 'Resultados de la búsqueda' }),
      ).not.toBeInTheDocument();
    });

    it('"Por caja" reparte las cajas en más columnas según el ancho y usa todo el ancho de la página', async function () {
      vi.mocked(listarUbicaciones).mockResolvedValue([
        { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1', productos: 2 },
      ]);
      renderizar('/ubicaciones?vista=por-caja');

      const cuarto = await screen.findByRole('region', { name: 'Cuarto 1' });
      expect(within(cuarto).getByRole('list')).toHaveClass(
        'grid',
        'grid-cols-2',
        'sm:grid-cols-3',
        'md:grid-cols-4',
        'lg:grid-cols-6',
      );
      expect(pagina().className).not.toMatch(/max-w-/);
    });

    it('"Por caja" muestra los productos de una caja abierta en cuadrícula bajo su título', async function () {
      vi.mocked(listarUbicaciones).mockResolvedValue([
        { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1', productos: 12 },
      ]);
      listarProductosSimulado.mockResolvedValue(crearProductos(12));
      renderizar('/ubicaciones?vista=por-caja&caja=1');

      const productos = await screen.findByRole('list', { name: 'Productos de la caja' });
      expect(productos).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
      expect(within(productos).getAllByRole('listitem')).toHaveLength(12);
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      const titulo = screen.getByRole('heading', { name: 'Cuarto 1 · Caja 1' });
      expect(titulo.parentElement).toContainElement(productos);
    });
  });
});
