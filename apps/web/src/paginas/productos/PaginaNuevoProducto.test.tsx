import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { Permiso, ProductoDetalleConCostos } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarCategoriasCatalogo } from '../../api/catalogo';
import { crearCategoria, crearProducto, listarCategorias } from '../../api/inventario';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { PaginaNuevoProducto } from './PaginaNuevoProducto';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarCategoriasCatalogo: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarCategorias: vi.fn(),
    crearCategoria: vi.fn(),
    crearProducto: vi.fn(),
  };
});

const listarCategoriasSimulado = vi.mocked(listarCategorias);
const crearCategoriaSimulado = vi.mocked(crearCategoria);
const crearProductoSimulado = vi.mocked(crearProducto);

function FichaPrueba() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Ficha con aviso: {estado?.aviso ?? 'ninguno'}</p>;
}

const SESION_ENCARGADA = crearSesion({ usuario: { id: 2, nombre: 'Encargada', rol: 'encargada' } });

function sesionCon(permisos: Permiso[]) {
  return crearSesion({ usuario: { id: 8, nombre: 'Usuario', rol: 'empacador', permisos } });
}

function renderizar(sesion: ValorSesion = SESION_ENCARGADA) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter(
    [
      { path: '/productos/nuevo', Component: PaginaNuevoProducto },
      { path: '/productos/:id', Component: FichaPrueba },
      {
        path: '/',
        Component: function () {
          return <p>Inicio</p>;
        },
      },
    ],
    { initialEntries: ['/productos/nuevo'] },
  );
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return { enrutador, invalidar };
}

async function completarBasicos(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText('Código'), 'p-200');
  await usuario.type(screen.getByLabelText('Nombre'), 'Vaso térmico');
  await screen.findByRole('option', { name: 'Hogar' });
  await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Hogar');
  await usuario.type(screen.getByLabelText('Precio de venta'), '22.000');
}

describe('PaginaNuevoProducto', function () {
  beforeEach(function () {
    listarCategoriasSimulado.mockReset();
    crearCategoriaSimulado.mockReset();
    crearProductoSimulado.mockReset();
    listarCategoriasSimulado.mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
    crearProductoSimulado.mockResolvedValue({ id: 42 } as ProductoDetalleConCostos);
    vi.mocked(listarCategoriasCatalogo).mockReset();
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([crearCategoriaDePrueba(3, 'Hogar')]);
  });

  it('sin variantes envía una variante sin nombre con los montos interpretados y navega con el aviso', async function () {
    const usuario = userEvent.setup();
    const { invalidar } = renderizar();
    await completarBasicos(usuario);

    expect(screen.getByLabelText('Código')).toHaveValue('P-200');
    await usuario.type(screen.getByLabelText('Costo'), '8.000,25');
    await usuario.clear(screen.getByLabelText('Stock mínimo'));
    await usuario.type(screen.getByLabelText('Stock mínimo'), '5');
    await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

    expect(
      await screen.findByText(
        'Ficha con aviso: Producto creado. Agrega una foto para el catálogo.',
      ),
    ).toBeInTheDocument();
    expect(crearProductoSimulado).toHaveBeenCalledWith({
      codigo: 'P-200',
      nombre: 'Vaso térmico',
      descripcion: undefined,
      categoriaId: 3,
      precio: 22000,
      manejaVariantes: false,
      variantes: [{ costo: 8000.25, stockMinimo: 5 }],
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
  });

  it('con variantes envía las filas y permite agregar y quitar con un mínimo de 2', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await completarBasicos(usuario);
    await usuario.click(screen.getByLabelText(/Este producto tiene variantes/));

    expect(screen.getByRole('button', { name: 'Quitar variante 1' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Agregar variante' }));
    expect(screen.getByRole('button', { name: 'Quitar variante 1' })).toBeEnabled();

    const datos = [
      ['Rojo', 'r-1', '1.000', '2'],
      ['Azul', '', '1.200,5', '0'],
      ['Verde', '', '999', '1'],
    ];
    for (const [indice, [nombre, codigo, costo, minimo]] of datos.entries()) {
      const numero = indice + 1;
      await usuario.type(screen.getByLabelText(`Nombre de la variante ${numero}`), nombre);
      if (codigo) {
        await usuario.type(
          screen.getByLabelText(`Código de la variante ${numero} (opcional)`),
          codigo,
        );
      }
      await usuario.type(screen.getByLabelText(`Costo de la variante ${numero}`), costo);
      await usuario.clear(screen.getByLabelText(`Stock mínimo de la variante ${numero}`));
      await usuario.type(screen.getByLabelText(`Stock mínimo de la variante ${numero}`), minimo);
    }
    await usuario.click(screen.getByRole('button', { name: 'Quitar variante 3' }));
    expect(screen.queryByLabelText('Nombre de la variante 3')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quitar variante 1' })).toBeDisabled();

    await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

    await waitFor(function () {
      expect(crearProductoSimulado).toHaveBeenCalled();
    });
    expect(crearProductoSimulado.mock.calls[0][0]).toMatchObject({
      manejaVariantes: true,
      variantes: [
        { nombre: 'Rojo', codigo: 'R-1', costo: 1000, stockMinimo: 2 },
        { nombre: 'Azul', codigo: undefined, costo: 1200.5, stockMinimo: 0 },
      ],
    });
  });

  it('un monto inválido muestra el error junto al campo y no envía', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await completarBasicos(usuario);
    await usuario.clear(screen.getByLabelText('Precio de venta'));
    await usuario.type(screen.getByLabelText('Precio de venta'), '22.00');
    await usuario.type(screen.getByLabelText('Costo'), 'abc');

    await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

    const mensaje = 'Escribe un valor válido, por ejemplo 22.000 o 12.500,50';
    expect(screen.getAllByText(mensaje)).toHaveLength(2);
    expect(screen.getByLabelText('Precio de venta')).toHaveAttribute('aria-invalid', 'true');
    expect(crearProductoSimulado).not.toHaveBeenCalled();
  });

  it('crear una categoría la deja seleccionada', async function () {
    const jardin = crearCategoriaDePrueba(9, 'Jardín');
    crearCategoriaSimulado.mockImplementation(function () {
      listarCategoriasSimulado.mockResolvedValue([
        crearCategoriaDePrueba(1, 'Aseo'),
        crearCategoriaDePrueba(3, 'Hogar'),
        jardin,
      ]);
      return Promise.resolve(jardin);
    });
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByRole('option', { name: 'Hogar' });

    await usuario.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    await usuario.type(screen.getByLabelText('Nombre de la nueva categoría'), 'Jardín');
    await usuario.click(screen.getByRole('button', { name: 'Crear categoría' }));

    await waitFor(function () {
      expect(screen.getByLabelText('Categoría')).toHaveValue('9');
    });
    expect(crearCategoriaSimulado).toHaveBeenCalledWith({ nombre: 'Jardín' });
    expect(screen.getByRole('option', { name: 'Jardín' })).toBeInTheDocument();
  });

  it('muestra el 409 del servidor', async function () {
    crearProductoSimulado.mockRejectedValue(
      new ErrorApi(409, ['El código de producto P-200 ya está registrado']),
    );
    const usuario = userEvent.setup();
    renderizar();
    await completarBasicos(usuario);
    await usuario.type(screen.getByLabelText('Costo'), '1000');

    await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El código de producto P-200 ya está registrado',
    );
  });

  describe('según los permisos', function () {
    it('con productos.ver y productos.gestionar usa las categorías de inventario y vuelve a la lista al cancelar', async function () {
      renderizar(sesionCon(['productos.ver', 'productos.gestionar']));

      expect(await screen.findByRole('option', { name: 'Aseo' })).toBeInTheDocument();
      expect(listarCategoriasCatalogo).not.toHaveBeenCalled();
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/productos');
      expect(screen.queryByRole('button', { name: 'Nueva categoría' })).not.toBeInTheDocument();
    });

    it('con solo productos.gestionar carga las categorías públicas sin errores', async function () {
      renderizar(sesionCon(['productos.gestionar']));

      expect(await screen.findByRole('option', { name: 'Hogar' })).toBeInTheDocument();
      expect(listarCategoriasSimulado).not.toHaveBeenCalled();
      expect(
        screen.getByText('Solo aparecen las categorías que ya tienen productos en el catálogo.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/');
    });

    it('con solo productos.gestionar, al crear se queda en un formulario limpio con el aviso', async function () {
      const usuario = userEvent.setup();
      const { enrutador } = renderizar(sesionCon(['productos.gestionar']));
      await completarBasicos(usuario);
      await usuario.type(screen.getByLabelText('Costo'), '8000');

      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      expect(await screen.findByText('Producto creado.')).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/productos/nuevo');
      expect(screen.getByLabelText('Código')).toHaveValue('');
      expect(crearProductoSimulado).toHaveBeenCalledTimes(1);
    });

    it('sin categorias.gestionar no ofrece crear categorías y con el permiso sí', async function () {
      renderizar(sesionCon(['productos.ver', 'productos.gestionar', 'categorias.gestionar']));

      expect(await screen.findByRole('button', { name: 'Nueva categoría' })).toBeInTheDocument();
    });
  });
});
