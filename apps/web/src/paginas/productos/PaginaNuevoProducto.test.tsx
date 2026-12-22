import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { FotoProducto, Permiso, ProductoDetalleConCostos } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarCategoriasCatalogo } from '../../api/catalogo';
import { crearCategoria, crearProducto, listarCategorias, subirFoto } from '../../api/inventario';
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
    subirFoto: vi.fn(),
  };
});

const listarCategoriasSimulado = vi.mocked(listarCategorias);
const crearCategoriaSimulado = vi.mocked(crearCategoria);
const crearProductoSimulado = vi.mocked(crearProducto);
const subirFotoSimulado = vi.mocked(subirFoto);

function crearArchivo(nombre: string, tipo = 'image/jpeg', tamano = 10): File {
  return new File([new Uint8Array(tamano)], nombre, { type: tipo });
}

function FichaPrueba() {
  const estado = useLocation().state as EstadoConAviso | null;
  return <p>Ficha con aviso: {estado?.aviso ?? 'ninguno'}</p>;
}

const SESION_ENCARGADA = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});

function sesionCon(permisos: Permiso[]) {
  return crearSesion({
    usuario: { id: 8, nombre: 'Usuario', rolPredeterminado: 'empacador', permisos },
  });
}

function renderizar(sesion: ValorSesion = SESION_ENCARGADA) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter(
    [
      { path: '/productos/nuevo', Component: PaginaNuevoProducto },
      { path: '/productos/:id', Component: FichaPrueba },
      {
        path: '/inicio',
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
    subirFotoSimulado.mockReset();
    subirFotoSimulado.mockResolvedValue({} as FotoProducto);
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
      descuentoPorcentaje: null,
      manejaVariantes: false,
      variantes: [{ costo: 8000.25, stockMinimo: 5, stockInicial: 0 }],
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
      expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute('href', '/inicio');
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

  describe('fotos al crear', function () {
    const A = crearArchivo('a.jpg');
    const B = crearArchivo('b.png', 'image/png');
    const C = crearArchivo('c.webp', 'image/webp');

    async function completar(usuario: ReturnType<typeof userEvent.setup>, archivos: File[]) {
      await completarBasicos(usuario);
      await usuario.type(screen.getByLabelText('Costo'), '8000');
      await usuario.upload(screen.getByLabelText('Elegir fotos'), archivos);
    }

    function crear(usuario: ReturnType<typeof userEvent.setup>) {
      return usuario.click(screen.getByRole('button', { name: 'Crear producto' }));
    }

    it('sin fotos no llama a la subida', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarBasicos(usuario);
      await usuario.type(screen.getByLabelText('Costo'), '8000');

      await crear(usuario);

      await screen.findByText(/Ficha con aviso: Producto creado\. Agrega/);
      expect(subirFotoSimulado).not.toHaveBeenCalled();
    });

    it('crea el producto, sube todas las fotos en orden y llega a la ficha', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completar(usuario, [A, B]);

      await crear(usuario);

      expect(
        await screen.findByText('Ficha con aviso: Producto creado con sus fotos.'),
      ).toBeInTheDocument();
      expect(crearProductoSimulado).toHaveBeenCalledTimes(1);
      expect(subirFotoSimulado.mock.calls).toEqual([
        [42, A],
        [42, B],
      ]);
    });

    it('con solo productos.gestionar sube las fotos y deja un formulario limpio', async function () {
      const usuario = userEvent.setup();
      renderizar(sesionCon(['productos.gestionar']));
      await completar(usuario, [A]);

      await crear(usuario);

      expect(await screen.findByText('Producto creado.')).toBeInTheDocument();
      expect(subirFotoSimulado).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Código')).toHaveValue('');
      expect(screen.queryByRole('list', { name: 'Fotos seleccionadas' })).not.toBeInTheDocument();
    });

    it('rechaza tipo y tamaño, y conserva las válidas', async function () {
      const usuario = userEvent.setup({ applyAccept: false });
      renderizar();

      await usuario.upload(screen.getByLabelText('Elegir fotos'), [
        crearArchivo('doc.pdf', 'application/pdf'),
        crearArchivo('enorme.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
        A,
      ]);

      const aviso = screen.getByRole('alert');
      expect(aviso).toHaveTextContent('doc.pdf: el formato debe ser JPG, PNG o WebP');
      expect(aviso).toHaveTextContent('enorme.jpg: pesa más de 10 MB');
      expect(
        within(screen.getByRole('list', { name: 'Fotos seleccionadas' })).getAllByRole('listitem'),
      ).toHaveLength(1);
    });

    it('no acepta más de 10 fotos y bloquea Agregar fotos', async function () {
      const usuario = userEvent.setup();
      renderizar();
      const archivos = Array.from({ length: 11 }, function (_valor, indice) {
        return crearArchivo(`f${indice}.jpg`);
      });

      await usuario.upload(screen.getByLabelText('Elegir fotos'), archivos);

      expect(screen.getByRole('alert')).toHaveTextContent(
        'f10.jpg: supera el máximo de 10 fotos por producto',
      );
      expect(screen.getByText('10 de 10 fotos')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Agregar fotos' })).toBeDisabled();
    });

    it('una foto quitada no se sube', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completar(usuario, [A, B]);

      await usuario.click(screen.getByRole('button', { name: 'Quitar a.jpg' }));
      await crear(usuario);

      await screen.findByText('Ficha con aviso: Producto creado con sus fotos.');
      expect(subirFotoSimulado.mock.calls).toEqual([[42, B]]);
    });

    it('si el producto no se crea no sube nada y conserva la selección', async function () {
      const usuario = userEvent.setup();
      crearProductoSimulado.mockRejectedValue(new ErrorApi(409, ['El código ya existe']));
      renderizar();
      await completar(usuario, [A]);

      await crear(usuario);

      expect(await screen.findByText('El código ya existe')).toBeInTheDocument();
      expect(subirFotoSimulado).not.toHaveBeenCalled();
      expect(screen.getByRole('list', { name: 'Fotos seleccionadas' })).toHaveTextContent('a.jpg');
    });

    it('si una foto falla conserva el producto y el reintento solo sube las pendientes', async function () {
      const usuario = userEvent.setup();
      subirFotoSimulado
        .mockResolvedValueOnce({} as FotoProducto)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el servidor']))
        .mockResolvedValueOnce({} as FotoProducto);
      const { enrutador } = renderizar();
      await completar(usuario, [A, B, C]);

      await crear(usuario);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El producto ya quedó guardado, pero una foto no se pudo subir.',
      );
      expect(screen.getByRole('list', { name: 'Subidas' })).toHaveTextContent(
        'Error: Falló el servidor',
      );
      expect(enrutador.state.location.pathname).toBe('/productos/nuevo');
      expect(subirFotoSimulado).toHaveBeenCalledTimes(3);
      expect(screen.queryByRole('button', { name: 'Crear producto' })).not.toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar fotos pendientes' }));

      await screen.findByText('Ficha con aviso: Producto creado con sus fotos.');
      expect(subirFotoSimulado).toHaveBeenCalledTimes(4);
      expect(subirFotoSimulado.mock.calls[3]).toEqual([42, B]);
      expect(crearProductoSimulado).toHaveBeenCalledTimes(1);
    });

    it('si el reintento falla sigue ofreciéndolo y se puede continuar sin esas fotos', async function () {
      const usuario = userEvent.setup();
      subirFotoSimulado.mockRejectedValue(new ErrorApi(500, ['Falló el servidor']));
      renderizar();
      await completar(usuario, [A, B]);

      await crear(usuario);
      await screen.findByText(/2 fotos no se pudieron subir/);
      await usuario.click(screen.getByRole('button', { name: 'Reintentar fotos pendientes' }));
      await waitFor(function () {
        expect(subirFotoSimulado).toHaveBeenCalledTimes(4);
      });
      await screen.findByText(/2 fotos no se pudieron subir/);

      await usuario.click(screen.getByRole('button', { name: 'Continuar sin estas fotos' }));

      await screen.findByText(/Ficha con aviso: Producto creado\. Agrega/);
      expect(crearProductoSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('descuento', function () {
    function vistaPrevia() {
      return screen.getByRole('region', { name: 'Vista previa del precio' });
    }

    async function completarSinVariantes(usuario: ReturnType<typeof userEvent.setup>) {
      await completarBasicos(usuario);
      await usuario.type(screen.getByLabelText('Costo'), '8.000');
    }

    it('muestra la vista previa del precio normal, el descuento y el final', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarBasicos(usuario);

      expect(vistaPrevia()).toHaveTextContent('Sin descuento');
      await usuario.type(screen.getByLabelText('Descuento (opcional)'), '12,5');

      const texto = (vistaPrevia().textContent ?? '').replace(/\s/g, ' ');
      expect(texto).toContain('Precio normal$ 22.000');
      expect(texto).toContain('Descuento12,5 %');
      expect(texto).toContain('Precio final$ 19.250');
    });

    it('envía el porcentaje interpretado junto al precio normal', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarSinVariantes(usuario);
      await usuario.type(screen.getByLabelText('Descuento (opcional)'), '33,33');
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      await screen.findByText(/Ficha con aviso/);
      expect(crearProductoSimulado).toHaveBeenCalledWith(
        expect.objectContaining({ precio: 22000, descuentoPorcentaje: 33.33 }),
      );
    });

    it('acepta 0 como sin descuento', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarSinVariantes(usuario);
      await usuario.type(screen.getByLabelText('Descuento (opcional)'), '0');

      expect(vistaPrevia()).toHaveTextContent('Sin descuento');
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      await screen.findByText(/Ficha con aviso/);
      expect(crearProductoSimulado).toHaveBeenCalledWith(
        expect.objectContaining({ descuentoPorcentaje: 0 }),
      );
    });

    it.each(['101', '12,345', '-5', 'diez'])(
      'con %s muestra el error y no envía',
      async function (valor) {
        const usuario = userEvent.setup();
        renderizar();
        await completarSinVariantes(usuario);
        await usuario.type(screen.getByLabelText('Descuento (opcional)'), valor);
        await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

        expect(
          await screen.findByText(
            'Escribe un porcentaje entre 0 y 100, con máximo 2 decimales, por ejemplo 15 o 12,5',
          ),
        ).toBeInTheDocument();
        expect(screen.getByLabelText('Descuento (opcional)')).toHaveAttribute(
          'aria-invalid',
          'true',
        );
        expect(crearProductoSimulado).not.toHaveBeenCalled();
      },
    );
  });

  describe('stock inicial', function () {
    async function completarSinVariantes(usuario: ReturnType<typeof userEvent.setup>) {
      await completarBasicos(usuario);
      await usuario.type(screen.getByLabelText('Costo'), '8.000');
    }

    it('sin variantes distingue stock inicial de stock mínimo y envía ambos', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarSinVariantes(usuario);

      const inicial = screen.getByLabelText('Stock inicial');
      const minimo = screen.getByLabelText('Stock mínimo');
      expect(inicial).toHaveValue('0');
      expect(inicial).toHaveAttribute('inputmode', 'numeric');
      expect(inicial).toHaveAccessibleDescription(
        'Unidades que ya tienes. Se registran como entrada de mercancía.',
      );
      expect(minimo).toHaveAccessibleDescription(
        'Por debajo de este número aparece en alertas de stock.',
      );
      await usuario.clear(inicial);
      await usuario.type(inicial, '12');
      await usuario.clear(minimo);
      await usuario.type(minimo, '3');
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      await screen.findByText(/Ficha con aviso/);
      expect(crearProductoSimulado.mock.calls[0][0].variantes).toEqual([
        { costo: 8000, stockMinimo: 3, stockInicial: 12 },
      ]);
    });

    it('con variantes envía el stock inicial de cada una, también cero', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarBasicos(usuario);
      await usuario.click(screen.getByLabelText(/Este producto tiene variantes/));
      await usuario.type(screen.getByLabelText('Nombre de la variante 1'), 'Rojo');
      await usuario.type(screen.getByLabelText('Costo de la variante 1'), '1.000');
      await usuario.clear(screen.getByLabelText('Stock inicial de la variante 1'));
      await usuario.type(screen.getByLabelText('Stock inicial de la variante 1'), '5');
      await usuario.type(screen.getByLabelText('Nombre de la variante 2'), 'Azul');
      await usuario.type(screen.getByLabelText('Costo de la variante 2'), '1.200');

      expect(screen.getByLabelText('Stock mínimo de la variante 1')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      await screen.findByText(/Ficha con aviso/);
      expect(crearProductoSimulado.mock.calls[0][0].variantes).toEqual([
        expect.objectContaining({ nombre: 'Rojo', stockInicial: 5, stockMinimo: 0 }),
        expect.objectContaining({ nombre: 'Azul', stockInicial: 0, stockMinimo: 0 }),
      ]);
    });

    it.each(['-1', '1.5', '2,5', 'e'])(
      'con %s muestra el error junto al campo y no envía',
      async function (valor) {
        const usuario = userEvent.setup();
        renderizar();
        await completarSinVariantes(usuario);
        const inicial = screen.getByLabelText('Stock inicial');
        await usuario.clear(inicial);
        await usuario.type(inicial, valor);
        await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

        expect(
          await screen.findByText('Escribe un número entero de 0 en adelante, sin decimales'),
        ).toBeInTheDocument();
        expect(screen.getByLabelText('Stock inicial')).toHaveAttribute('aria-invalid', 'true');
        expect(crearProductoSimulado).not.toHaveBeenCalled();
      },
    );

    it('un valor inválido en una variante marca solo ese campo', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarBasicos(usuario);
      await usuario.click(screen.getByLabelText(/Este producto tiene variantes/));
      await usuario.type(screen.getByLabelText('Nombre de la variante 1'), 'Rojo');
      await usuario.type(screen.getByLabelText('Costo de la variante 1'), '1.000');
      await usuario.type(screen.getByLabelText('Nombre de la variante 2'), 'Azul');
      await usuario.type(screen.getByLabelText('Costo de la variante 2'), '1.200');
      await usuario.clear(screen.getByLabelText('Stock inicial de la variante 2'));
      await usuario.type(screen.getByLabelText('Stock inicial de la variante 2'), '-4');
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      expect(screen.getByLabelText('Stock inicial de la variante 2')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(screen.getByLabelText('Stock inicial de la variante 1')).not.toHaveAttribute(
        'aria-invalid',
      );
      expect(crearProductoSimulado).not.toHaveBeenCalled();
    });

    it('sin permiso para registrar entradas no muestra el campo ni envía stock inicial', async function () {
      const usuario = userEvent.setup();
      renderizar(sesionCon(['productos.ver', 'productos.gestionar']));
      await completarSinVariantes(usuario);

      expect(screen.queryByLabelText('Stock inicial')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Stock mínimo')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      await screen.findByText(/Ficha con aviso/);
      expect(crearProductoSimulado.mock.calls[0][0].variantes[0]).not.toHaveProperty(
        'stockInicial',
      );
    });

    it('si la api rechaza el stock inicial muestra su mensaje', async function () {
      const usuario = userEvent.setup();
      crearProductoSimulado.mockRejectedValue(
        new ErrorApi(403, [
          'No tienes permiso para registrar stock inicial. Crea el producto con stock inicial en 0 o pide que registren la entrada.',
        ]),
      );
      renderizar();
      await completarSinVariantes(usuario);
      await usuario.clear(screen.getByLabelText('Stock inicial'));
      await usuario.type(screen.getByLabelText('Stock inicial'), '4');
      await usuario.click(screen.getByRole('button', { name: 'Crear producto' }));

      expect(
        await screen.findByText(/No tienes permiso para registrar stock inicial/),
      ).toBeInTheDocument();
    });

    it('las filas de variantes se adaptan al ancho del formulario', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await completarBasicos(usuario);
      await usuario.click(screen.getByLabelText(/Este producto tiene variantes/));

      const fila = screen.getByLabelText('Nombre de la variante 1').closest('.grid') as HTMLElement;
      expect(fila).toHaveClass('@xl:grid-cols-2');
      expect(fila.closest('fieldset')).toHaveClass('@container');
    });
  });
});
