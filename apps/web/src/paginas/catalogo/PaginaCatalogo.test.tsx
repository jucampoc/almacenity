import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarCatalogo, listarCategoriasCatalogo } from '../../api/catalogo';
import { obtenerPerfil } from '../../api/seguridad';
import {
  crearPagina,
  ESCOBA_CATALOGO,
  OLLA_AGOTADA,
  renderizarComo,
  renderizarConProveedor,
  TOALLA_CATALOGO,
} from '../../pruebas/catalogo';
import { crearPerfil } from '../../pruebas/sesion';
import { guardarEmpresaPestana } from '../../sesion/almacenamiento';
import { varianteDeEtiqueta } from '../../pruebas/consultas';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return {
    ...original,
    listarCatalogo: vi.fn(),
    listarCategoriasCatalogo: vi.fn(),
    obtenerProductoCatalogo: vi.fn(),
  };
});

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, obtenerPerfil: vi.fn() };
});

const listarCatalogoSimulado = vi.mocked(listarCatalogo);
const obtenerPerfilSimulado = vi.mocked(obtenerPerfil);

function tarjeta(nombre: string) {
  return screen.getByRole('link', { name: nombre });
}

describe('PaginaCatalogo', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    listarCatalogoSimulado.mockReset();
    obtenerPerfilSimulado.mockReset();
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([
      { id: 1, nombre: 'Aseo' },
      { id: 2, nombre: 'Cocina' },
      { id: 3, nombre: 'Hogar' },
    ]);
    listarCatalogoSimulado.mockResolvedValue(
      crearPagina([ESCOBA_CATALOGO, TOALLA_CATALOGO, OLLA_AGOTADA]),
    );
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('sesión', function () {
    it('sin sesión se ve el catálogo con "Iniciar sesión" y no consulta el perfil', async function () {
      renderizarConProveedor('/catalogo');

      expect(await screen.findByRole('heading', { name: 'Catálogo' })).toBeInTheDocument();
      expect(await screen.findByText('3 de 3 productos')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
        'href',
        '/iniciar-sesion',
      );
      expect(obtenerPerfilSimulado).not.toHaveBeenCalled();
      expect(document.title).toBe('Catálogo · Almacenity');
      expect(screen.getByRole('link', { name: 'Carrito vacío' })).toHaveAttribute(
        'href',
        '/catalogo/carrito',
      );
    });

    it('"Iniciar sesión" guarda /catalogo como origen', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarConProveedor('/catalogo');

      await usuario.click(await screen.findByRole('link', { name: 'Iniciar sesión' }));

      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
      expect(enrutador.state.location.state).toEqual({ origen: '/catalogo' });
    });

    it('con sesión de personal muestra el nombre del usuario y "Mi panel"', async function () {
      guardarEmpresaPestana('bodega');
      obtenerPerfilSimulado.mockResolvedValue(
        crearPerfil({ id: 2, nombre: 'Encargada Uno', rolPredeterminado: 'encargada' }),
      );
      renderizarConProveedor('/catalogo');

      expect(await screen.findByText('Encargada Uno')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Mi panel' })).toHaveAttribute('href', '/inicio');
      expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
    });

    it('con sesión de cliente muestra su navegación sin "Mi panel"', async function () {
      guardarEmpresaPestana('bodega');
      obtenerPerfilSimulado.mockResolvedValue(
        crearPerfil({ id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' }),
      );
      renderizarConProveedor('/catalogo');

      expect(
        await screen.findByRole('navigation', { name: 'Navegación del cliente' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
    });

    it('mientras la sesión se restaura el catálogo ya se muestra', async function () {
      guardarEmpresaPestana('bodega');
      obtenerPerfilSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      renderizarConProveedor('/catalogo');

      expect(await screen.findByRole('link', { name: 'Toalla de baño' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument();
    });
  });

  describe('tarjetas', function () {
    it('muestran precio, disponible, foto o recuadro y enlazan al detalle', async function () {
      renderizarComo(null, '/catalogo');

      const toalla = await screen.findByRole('link', { name: 'Toalla de baño' });
      expect(toalla).toHaveAttribute('href', '/catalogo/7');
      expect(within(toalla).getByText('$ 22.000')).toBeInTheDocument();
      expect(within(toalla).getByText('Disponible: 45')).toBeInTheDocument();
      const foto = within(toalla).getByRole('img', { name: 'Toalla de baño' });
      expect(foto).toHaveAttribute('src', '/api/archivos/productos/7/a-miniatura.webp');
      expect(foto).toHaveAttribute('loading', 'lazy');
      expect(foto).not.toHaveClass('opacity-50');

      const escoba = tarjeta('Escoba plástica');
      expect(
        within(escoba).getByRole('img', { name: 'Escoba plástica sin foto' }),
      ).toBeInTheDocument();
      expect(within(escoba).getByText('$ 9.900')).toBeInTheDocument();
    });

    it('las agotadas muestran la etiqueta Agotado y la foto atenuada', async function () {
      renderizarComo(null, '/catalogo');

      const olla = await screen.findByRole('link', { name: 'Olla de aluminio 20 cm' });
      expect(varianteDeEtiqueta(within(olla).getByText('Agotado'))).toBe('red');
      expect(within(olla).queryByText(/Disponible/)).not.toBeInTheDocument();
      expect(within(olla).getByRole('img', { name: 'Olla de aluminio 20 cm' })).toHaveClass(
        'opacity-50',
      );
    });
  });

  describe('filtros y paginación', function () {
    it('la búsqueda consulta tras la espera y queda en la URL', async function () {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const enrutador = renderizarComo(null, '/catalogo');
      await screen.findByText('3 de 3 productos');

      await usuario.type(screen.getByLabelText('Buscar productos'), 'toa');
      expect(listarCatalogoSimulado).not.toHaveBeenCalledWith({ busqueda: 'toa', pagina: 1 });
      await act(async function () {
        await vi.advanceTimersByTimeAsync(300);
      });

      await waitFor(function () {
        expect(listarCatalogoSimulado).toHaveBeenCalledWith({ busqueda: 'toa', pagina: 1 });
      });
      expect(enrutador.state.location.search).toBe('?busqueda=toa');
    });

    it('la categoría y "Solo disponibles" se envían y quedan en la URL', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(null, '/catalogo');
      const categorias = await screen.findByRole('group', { name: 'Categorías' });
      await screen.findByRole('button', { name: 'Hogar' });

      await usuario.click(within(categorias).getByRole('button', { name: 'Hogar' }));
      await usuario.click(screen.getByRole('switch', { name: 'Solo disponibles' }));

      await waitFor(function () {
        expect(listarCatalogoSimulado).toHaveBeenLastCalledWith({
          categoriaId: 3,
          soloDisponibles: true,
          pagina: 1,
        });
      });
      expect(enrutador.state.location.search).toBe('?categoria=3&disponibles=1');
      expect(within(categorias).getByRole('button', { name: 'Hogar' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      await usuario.click(within(categorias).getByRole('button', { name: 'Todas' }));

      expect(enrutador.state.location.search).toBe('?disponibles=1');
    });

    it('"Cargar más" pide la página siguiente y desaparece en la última', async function () {
      listarCatalogoSimulado
        .mockResolvedValueOnce(
          crearPagina([ESCOBA_CATALOGO, TOALLA_CATALOGO], {
            total: 3,
            totalPaginas: 2,
            porPagina: 2,
          }),
        )
        .mockResolvedValueOnce(
          crearPagina([OLLA_AGOTADA], { total: 3, totalPaginas: 2, porPagina: 2, pagina: 2 }),
        );
      const usuario = userEvent.setup();
      renderizarComo(null, '/catalogo');
      await screen.findByText('2 de 3 productos');

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByText('3 de 3 productos')).toBeInTheDocument();
      expect(listarCatalogoSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(
        within(screen.getByRole('list', { name: 'Productos' })).getAllByRole('listitem'),
      ).toHaveLength(3);
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('sin resultados ofrece limpiar los filtros', async function () {
      listarCatalogoSimulado.mockResolvedValue(crearPagina([]));
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(null, '/catalogo?busqueda=zzz&categoria=2');

      expect(await screen.findByText('No encontramos productos')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Limpiar filtros' }));

      expect(enrutador.state.location.search).toBe('');
      expect(screen.getByLabelText('Buscar productos')).toHaveValue('');
    });

    it('sin resultados y sin filtros no ofrece limpiar', async function () {
      listarCatalogoSimulado.mockResolvedValue(crearPagina([]));
      renderizarComo(null, '/catalogo');

      expect(await screen.findByText('No encontramos productos')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument();
    });

    it('muestra esqueletos mientras carga y un error con reintento', async function () {
      listarCatalogoSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      const usuario = userEvent.setup();
      renderizarComo(null, '/catalogo');

      expect(screen.getByRole('status', { name: 'Cargando productos' })).toBeInTheDocument();
      await usuario.click(await screen.findByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByText('3 de 3 productos')).toBeInTheDocument();
    });
  });

  describe('menú', function () {
    it.each([[{ id: 4, nombre: 'Distribuidor', rolPredeterminado: 'distribuidor' as const }]])(
      'el menú de %o enlaza al catálogo público y abre sin RutaProtegida',
      async function (usuario) {
        const interaccion = userEvent.setup();
        const enrutador = renderizarComo(usuario, '/');
        const [navegacion] = await screen.findAllByRole('navigation', { name: 'Secciones' });
        const enlace = within(navegacion).getByRole('link', { name: 'Catálogo' });
        expect(enlace).toHaveAttribute('href', '/catalogo');

        await interaccion.click(enlace);

        expect(await screen.findByRole('heading', { name: 'Catálogo' })).toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe('/catalogo');
        expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument();
      },
    );

    it('el catálogo abre sin sesión y sin pasar por el inicio de sesión', async function () {
      const enrutador = renderizarComo(null, '/catalogo');

      expect(await screen.findByRole('heading', { name: 'Catálogo' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/catalogo');
    });
  });

  describe('añadir desde la tarjeta', function () {
    it('"Añadir" agrega una unidad sin entrar al detalle', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(null, '/catalogo');

      await usuario.click(
        await screen.findByRole('button', { name: 'Añadir Escoba plástica al carrito' }),
      );

      expect(enrutador.state.location.pathname).toBe('/catalogo');
      expect(screen.getByText('Añadido')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Carrito, 1 unidad' })).toBeInTheDocument();
    });

    it('los productos con variantes muestran "Elegir" y los agotados no ofrecen añadir', async function () {
      renderizarComo(null, '/catalogo');

      expect(
        await screen.findByRole('link', { name: 'Elegir variante de Toalla de baño' }),
      ).toHaveAttribute('href', '/catalogo/7');
      expect(
        screen.queryByRole('button', { name: 'Añadir Toalla de baño al carrito' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Añadir Olla de aluminio 20 cm al carrito' }),
      ).not.toBeInTheDocument();
    });
  });
});
