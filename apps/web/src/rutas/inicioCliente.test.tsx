import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../api/configuracion';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarCatalogo,
  listarCategoriasCatalogo,
  listarVariantesCarrito,
  obtenerProductoCatalogo,
} from '../api/catalogo';
import { iniciarSesion, obtenerPerfil, obtenerPerfilPropio } from '../api/seguridad';
import { listarMisPedidos } from '../api/ventas';
import {
  cargarCarrito,
  crearLineaCarrito,
  crearPagina,
  DETALLE_ESCOBA,
  ESCOBA_CATALOGO,
  renderizarComo,
  renderizarConProveedor,
  TOALLA_CATALOGO,
} from '../pruebas/catalogo';
import { crearPaginaPedidos } from '../pruebas/pedidos';
import {
  crearPerfil,
  type UsuarioDePrueba,
  type RolDePrueba,
  usuarioSesion,
} from '../pruebas/sesion';

vi.mock('../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

vi.mock('../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/catalogo')>();
  return {
    ...original,
    listarCatalogo: vi.fn(),
    listarCategoriasCatalogo: vi.fn(),
    obtenerProductoCatalogo: vi.fn(),
    listarVariantesCarrito: vi.fn(),
  };
});

vi.mock('../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/seguridad')>();
  return {
    ...original,
    iniciarSesion: vi.fn(),
    obtenerPerfil: vi.fn(),
    obtenerPerfilPropio: vi.fn(),
  };
});

vi.mock('../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/ventas')>();
  return { ...original, listarMisPedidos: vi.fn() };
});

const CLIENTE: UsuarioDePrueba = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' };

function navegacionCliente() {
  return screen.getByRole('navigation', { name: 'Navegación del cliente' });
}

function botonMenu() {
  return screen.getByRole('button', { name: 'Menú' });
}

function configurarCompra(compraCentral: EstadoCompraCentral) {
  vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
    whatsappBodega: null,
    comprasDisponibles: true,
    compraCentral,
  });
}

beforeEach(function () {
  configurarCompra('no_configurada');
});

describe('inicio y navegación del cliente', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([ESCOBA_CATALOGO, TOALLA_CATALOGO]));
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([]);
    vi.mocked(obtenerProductoCatalogo).mockResolvedValue(DETALLE_ESCOBA);
    vi.mocked(listarVariantesCarrito).mockResolvedValue([]);
    vi.mocked(listarMisPedidos).mockResolvedValue(crearPaginaPedidos([]));
    vi.mocked(obtenerPerfilPropio).mockResolvedValue({
      ...crearPerfil(CLIENTE),
      telefono: '3000000004',
      correo: null,
      correoVerificado: false,
      clase: 'cliente',
      rolAsignado: { id: 5, nombre: 'Cliente', clase: 'cliente' },
    });
  });

  describe('inicio', function () {
    it('el cliente ve el catálogo en / y no el dashboard', async function () {
      const enrutador = renderizarComo(CLIENTE, '/');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Catálogo' }),
      ).toBeInTheDocument();
      expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/');
      expect(screen.queryByRole('heading', { name: /^Hola/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Secciones' })).not.toBeInTheDocument();
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveClass('w-full');
      expect(listarCatalogo).toHaveBeenCalledTimes(1);
    });

    it('al iniciar sesión como cliente sin origen llega al catálogo en /', async function () {
      vi.mocked(iniciarSesion).mockResolvedValue({
        tokenAcceso: 't',
        usuario: usuarioSesion(CLIENTE),
      });
      vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(CLIENTE));
      const usuario = userEvent.setup();
      const enrutador = renderizarConProveedor('/iniciar-sesion');

      await usuario.type(await screen.findByLabelText('Teléfono'), '3000000004');
      await usuario.type(screen.getByLabelText('Contraseña'), 'clave');
      await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Catálogo' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/');
    });

    it('sin sesión / sigue llevando al inicio de sesión', async function () {
      const enrutador = renderizarComo(null, '/');

      await screen.findByRole('button', { name: 'Ingresar' });
      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
    });
  });

  describe('navegación superior', function () {
    it('muestra Catálogo, Mis pedidos y Perfil, el carrito y cerrar sesión, sin "Mi panel"', async function () {
      cargarCarrito([crearLineaCarrito({ cantidad: 2 })]);
      renderizarComo(CLIENTE, '/');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      const enlaces = within(navegacionCliente()).getAllByRole('link');
      expect(
        enlaces.map(function (enlace) {
          return [enlace.textContent, enlace.getAttribute('href')];
        }),
      ).toEqual([
        ['Catálogo', '/'],
        ['Mis pedidos', '/mis-pedidos'],
        ['Perfil', '/perfil'],
      ]);
      expect(within(navegacionCliente()).getByRole('link', { name: 'Catálogo' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const encabezado = screen.getByRole('banner');
      expect(within(encabezado).getByRole('link', { name: 'Carrito, 2 unidades' })).toHaveAttribute(
        'href',
        '/catalogo/carrito',
      );
      expect(within(encabezado).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument();
      expect(
        within(encabezado).getByRole('link', { name: 'Almacenity, ir al inicio' }),
      ).toHaveAttribute('href', '/');
    });

    it('la navegación de escritorio se oculta en móvil y el menú solo aparece en móvil', async function () {
      renderizarComo(CLIENTE, '/');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(navegacionCliente()).toHaveClass('hidden', 'md:block');
      expect(botonMenu()).toHaveClass('md:hidden');
      expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toHaveClass(
        'hidden',
        'md:inline-flex',
      );
    });

    it('en móvil el menú abre las opciones, navega y se cierra', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(CLIENTE, '/');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });
      expect(botonMenu()).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByRole('navigation', { name: 'Menú del cliente' }),
      ).not.toBeInTheDocument();

      await usuario.click(botonMenu());

      expect(botonMenu()).toHaveAttribute('aria-expanded', 'true');
      const menu = screen.getByRole('navigation', { name: 'Menú del cliente' });
      expect(botonMenu()).toHaveAttribute('aria-controls', menu.id);
      expect(menu).toHaveClass('md:hidden');
      expect(
        within(menu)
          .getAllByRole('link')
          .map(function (enlace) {
            return enlace.textContent;
          }),
      ).toEqual(['Catálogo', 'Mis pedidos', 'Perfil']);
      expect(within(menu).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
      for (const control of [
        ...within(menu).getAllByRole('link'),
        within(menu).getByRole('button'),
      ]) {
        expect(control).toHaveClass('min-h-12');
      }

      await usuario.click(within(menu).getByRole('link', { name: 'Mis pedidos' }));

      expect(enrutador.state.location.pathname).toBe('/mis-pedidos');
      expect(
        screen.queryByRole('navigation', { name: 'Menú del cliente' }),
      ).not.toBeInTheDocument();
      expect(botonMenu()).toHaveAttribute('aria-expanded', 'false');
    });

    it('en móvil el menú se cierra al navegar desde el encabezado, por ejemplo con la marca', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(CLIENTE, '/mis-pedidos');
      await screen.findByRole('heading', { level: 1, name: 'Mis pedidos' });

      await usuario.click(botonMenu());
      await usuario.click(screen.getByRole('link', { name: 'Almacenity, ir al inicio' }));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Catálogo' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/');
      expect(
        screen.queryByRole('navigation', { name: 'Menú del cliente' }),
      ).not.toBeInTheDocument();
    });

    it('en móvil el menú se cierra con Escape', async function () {
      const usuario = userEvent.setup();
      renderizarComo(CLIENTE, '/');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      await usuario.click(botonMenu());
      await usuario.keyboard('{Escape}');

      expect(
        screen.queryByRole('navigation', { name: 'Menú del cliente' }),
      ).not.toBeInTheDocument();
    });

    it.each(['escritorio', 'móvil'])(
      'cerrar sesión desde %s cierra la sesión y lleva a iniciar sesión',
      async function (vista) {
        const usuario = userEvent.setup();
        vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(CLIENTE));
        localStorage.setItem('almacenity.token', 'token-cliente');
        const enrutador = renderizarConProveedor('/');
        await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

        if (vista === 'móvil') {
          await usuario.click(botonMenu());
          await usuario.click(
            within(screen.getByRole('navigation', { name: 'Menú del cliente' })).getByRole(
              'button',
              { name: 'Cerrar sesión' },
            ),
          );
        } else {
          await usuario.click(
            within(screen.getByRole('banner')).getAllByRole('button', { name: 'Cerrar sesión' })[0],
          );
        }

        await waitFor(function () {
          expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
        });
        expect(localStorage.getItem('almacenity.token')).toBeNull();
      },
    );

    it('"Mis pedidos" y "Perfil" se abren dentro de la misma navegación superior', async function () {
      const usuario = userEvent.setup();
      renderizarComo(CLIENTE, '/');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      await usuario.click(within(navegacionCliente()).getByRole('link', { name: 'Mis pedidos' }));
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Mis pedidos' }),
      ).toBeInTheDocument();
      expect(
        within(navegacionCliente()).getByRole('link', { name: 'Mis pedidos' }),
      ).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('navigation', { name: 'Secciones' })).not.toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveClass('max-w-6xl');

      await usuario.click(within(navegacionCliente()).getByRole('link', { name: 'Perfil' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Perfil' })).toBeInTheDocument();
      expect(await screen.findByLabelText('Teléfono')).toHaveValue('3000000004');

      await usuario.click(screen.getByRole('link', { name: 'Almacenity, ir al inicio' }));
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Catálogo' }),
      ).toBeInTheDocument();
    });
  });

  describe('rutas públicas del catálogo', function () {
    it.each([
      ['/catalogo', 'Catálogo'],
      ['/catalogo/1', 'Escoba plástica'],
      ['/catalogo/carrito', 'Carrito'],
    ])('%s sigue funcionando sin sesión', async function (ruta, titulo) {
      cargarCarrito([crearLineaCarrito()]);
      const enrutador = renderizarComo(null, ruta);

      expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe(ruta);
      expect(
        within(screen.getByRole('banner')).getByRole('link', { name: 'Iniciar sesión' }),
      ).toBeInTheDocument();
    });

    it.each([
      ['/catalogo', 'Catálogo'],
      ['/catalogo/1', 'Escoba plástica'],
      ['/catalogo/carrito', 'Carrito'],
      ['/catalogo/carrito/confirmar', 'Confirmar pedido'],
    ])('%s sigue funcionando para el cliente con su navegación', async function (ruta, titulo) {
      cargarCarrito([crearLineaCarrito()]);
      vi.mocked(listarVariantesCarrito).mockResolvedValue([
        {
          varianteId: 1,
          productoId: 1,
          codigo: 'P-001',
          nombre: 'Escoba plástica',
          variante: null,
          codigoVariante: null,
          precio: 9900,
          precioNormal: 9900,
          descuentoPorcentaje: null,
          disponible: 40,
          fotoMiniatura: null,
        },
      ]);
      const enrutador = renderizarComo(CLIENTE, ruta);

      expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe(ruta);
      expect(navegacionCliente()).toBeInTheDocument();
    });

    it('desde /catalogo el enlace Catálogo del cliente lleva a su inicio', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(CLIENTE, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(within(navegacionCliente()).getByRole('link', { name: 'Catálogo' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await usuario.click(within(navegacionCliente()).getByRole('link', { name: 'Catálogo' }));

      await act(async function () {
        await Promise.resolve();
      });
      expect(enrutador.state.location.pathname).toBe('/');
    });
  });

  describe('demás roles', function () {
    it('la página de inicio muestra el rol asignado, también uno personalizado', async function () {
      renderizarComo(
        {
          id: 2,
          nombre: 'Persona',
          rolPredeterminado: 'empacador',
          rolAsignado: { id: 6, nombre: 'Bodega nocturna', clase: 'empleado' },
        },
        '/',
      );

      expect(await screen.findByText('Rol: Bodega nocturna')).toBeInTheDocument();
    });

    it.each(['dueno', 'encargada', 'desarrollador', 'empacador', 'distribuidor'] as RolDePrueba[])(
      'el %s conserva su dashboard y su navegación en /',
      async function (rol) {
        const enrutador = renderizarComo({ id: 2, nombre: 'Persona', rolPredeterminado: rol }, '/');

        expect(await screen.findByRole('heading', { name: 'Hola, Persona' })).toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe('/');
        expect(screen.getAllByRole('navigation', { name: 'Secciones' }).length).toBeGreaterThan(0);
        expect(screen.getByRole('complementary')).toBeInTheDocument();
        expect(
          screen.queryByRole('navigation', { name: 'Navegación del cliente' }),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByRole('heading', { level: 1, name: 'Catálogo' }),
        ).not.toBeInTheDocument();
        expect(listarCatalogo).not.toHaveBeenCalled();
      },
    );

    it('el personal no puede abrir el perfil de cliente', async function () {
      const enrutador = renderizarComo(
        { id: 2, nombre: 'Persona', rolPredeterminado: 'encargada' },
        '/perfil',
      );

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });

    it('en /catalogo el personal conserva "Mi panel" y no ve la navegación del cliente', async function () {
      renderizarComo({ id: 2, nombre: 'Persona', rolPredeterminado: 'encargada' }, '/catalogo');
      await screen.findByRole('heading', { level: 1, name: 'Catálogo' });

      expect(screen.getByRole('link', { name: 'Mi panel' })).toHaveAttribute('href', '/');
      expect(
        screen.queryByRole('navigation', { name: 'Navegación del cliente' }),
      ).not.toBeInTheDocument();
    });
  });
});
