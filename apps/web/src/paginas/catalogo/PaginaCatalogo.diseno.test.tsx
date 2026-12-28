import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listarCatalogo, listarCategoriasCatalogo } from '../../api/catalogo';
import { RUTA_LOGO_MARCA } from '../../componentes/navegacion/MarcaAplicacion';
import {
  cargarCarrito,
  crearLineaCarrito,
  crearPagina,
  ESCOBA_CATALOGO,
  renderizarComo,
  TOALLA_CATALOGO,
} from '../../pruebas/catalogo';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return {
    ...original,
    listarCatalogo: vi.fn(),
    listarCategoriasCatalogo: vi.fn(),
    obtenerProductoCatalogo: vi.fn().mockReturnValue(new Promise(function () {})),
    listarVariantesCarrito: vi.fn().mockReturnValue(new Promise(function () {})),
  };
});

const CLIENTE: UsuarioDePrueba = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' };
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Marta', rolPredeterminado: 'encargada' };
const CUADRICULA = [
  'grid',
  'grid-cols-2',
  'gap-3',
  'sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]',
  'sm:gap-4',
];

function encabezado() {
  return screen.getByRole('banner');
}

function marca() {
  return within(encabezado()).getByRole('link', { name: 'Almacenity, ir al inicio' });
}

describe('PaginaCatalogo: diseño', function () {
  beforeEach(function () {
    localStorage.clear();
    vi.mocked(listarCatalogo).mockReset();
    vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([ESCOBA_CATALOGO, TOALLA_CATALOGO]));
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([{ id: 1, nombre: 'Aseo' }]);
  });

  describe('marca y encabezado', function () {
    it('muestra el logo y enlaza al inicio de la aplicación, como en el diseño principal', async function () {
      renderizarComo(null, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(marca()).toHaveAttribute('href', '/');
      const logo = within(marca()).getByRole('presentation');
      expect(logo).toHaveAttribute('src', RUTA_LOGO_MARCA);
      expect(logo).toHaveAttribute('alt', '');
      expect(marca()).toHaveClass('min-h-control');
      expect(within(marca()).getByText('Almacenity')).toHaveClass('hidden', 'sm:inline');
    });

    it('sin sesión conserva el carrito e "Iniciar sesión"', async function () {
      renderizarComo(null, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(within(encabezado()).getByRole('link', { name: 'Carrito vacío' })).toBeInTheDocument();
      expect(
        within(encabezado()).getByRole('link', { name: 'Iniciar sesión' }),
      ).toBeInTheDocument();
      expect(
        within(encabezado()).queryByRole('link', { name: 'Mi panel' }),
      ).not.toBeInTheDocument();
    });

    it('con sesión de cliente conserva el carrito y "Mis pedidos", sin "Mi panel"', async function () {
      cargarCarrito([crearLineaCarrito({ cantidad: 2 })]);
      renderizarComo(CLIENTE, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(
        within(encabezado()).getByRole('link', { name: 'Carrito, 2 unidades' }),
      ).toBeInTheDocument();
      expect(within(encabezado()).getByRole('link', { name: 'Mis pedidos' })).toBeInTheDocument();
      expect(
        within(encabezado()).queryByRole('link', { name: 'Mi panel' }),
      ).not.toBeInTheDocument();
      expect(
        within(encabezado()).queryByRole('link', { name: 'Iniciar sesión' }),
      ).not.toBeInTheDocument();
    });

    it('con sesión de personal muestra "Mi panel" sin "Mis pedidos"', async function () {
      renderizarComo(ENCARGADA, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(within(encabezado()).getByRole('link', { name: 'Mi panel' })).toBeInTheDocument();
      expect(
        within(encabezado()).queryByRole('link', { name: 'Mis pedidos' }),
      ).not.toBeInTheDocument();
    });

    it('al activar la marca navega sin recargar al inicio de la sesión', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      await usuario.click(marca());

      expect(enrutador.state.location.pathname).toBe('/inicio');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Hola, Marta' }),
      ).toBeInTheDocument();
    });
  });

  describe('ancho', function () {
    it('el catálogo usa todo el ancho disponible', async function () {
      renderizarComo(null, '/catalogo?categoria=1');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      const principal = screen.getByRole('main');
      expect(principal).toHaveClass('w-full');
      expect(principal.className).not.toMatch(/max-w-/);
    });

    it.each([
      ['el carrito', '/catalogo/carrito', null],
      ['la confirmación', '/catalogo/carrito/confirmar', CLIENTE],
      ['el detalle de producto', '/catalogo/1', null],
      ['el pedido recibido', '/catalogo/pedido/15', CLIENTE],
    ])('%s conserva el ancho cómodo', async function (_vista, ruta, usuario) {
      cargarCarrito([crearLineaCarrito()]);
      renderizarComo(usuario, ruta);

      const principal = await screen.findByRole('main');
      expect(principal).toHaveClass('mx-auto', 'max-w-6xl');
      expect(principal).not.toHaveClass('w-full');
    });

    it('al pasar del catálogo al carrito cambia al ancho cómodo', async function () {
      const enrutador = renderizarComo(null, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      await act(async function () {
        await enrutador.navigate('/catalogo/carrito');
      });

      expect(screen.getByRole('main')).toHaveClass('max-w-6xl');
    });
  });

  describe('cuadrícula y filtros', function () {
    it('la cuadrícula usa 2 columnas en celular y agrega columnas según el ancho real, con tarjetas de al menos 13rem', async function () {
      renderizarComo(null, '/catalogo');

      expect(screen.getByRole('status', { name: 'Cargando productos' })).toHaveClass(...CUADRICULA);
      const lista = await screen.findByRole('list', { name: 'Productos' });
      expect(lista).toHaveClass(...CUADRICULA);
      expect(lista.className).not.toMatch(/\b(md|lg):grid-cols-/);
      expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    });

    it('búsqueda, "Solo disponibles" y categorías forman un bloque de filtros', async function () {
      renderizarComo(null, '/catalogo');
      const filtros = await screen.findByRole('region', { name: 'Filtros del catálogo' });

      expect(
        within(filtros).getByRole('searchbox', { name: 'Buscar productos' }),
      ).toBeInTheDocument();
      expect(within(filtros).getByRole('switch', { name: 'Solo disponibles' })).toBeInTheDocument();
      const categorias = within(filtros).getByRole('group', { name: 'Categorías' });
      expect(await within(categorias).findByRole('button', { name: 'Aseo' })).toHaveClass(
        'min-h-control',
      );
      expect(categorias).toHaveClass('overflow-x-auto', 'sm:flex-wrap', 'sm:overflow-visible');
      expect(
        within(filtros).getByRole('switch', { name: 'Solo disponibles' }).closest('label'),
      ).toHaveClass('min-h-control');
    });
  });
});
