import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { CLAVE_CARRITO } from '../../carrito/almacenamiento';
import {
  listarCatalogo,
  listarCategoriasCatalogo,
  obtenerProductoCatalogo,
} from '../../api/catalogo';
import {
  cargarCarrito,
  crearLineaCarrito,
  crearPagina,
  DETALLE_ESCOBA,
  DETALLE_TOALLA,
  renderizarComo,
  TOALLA_CATALOGO,
} from '../../pruebas/catalogo';
import { fotosParaVariante } from './fotos';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return {
    ...original,
    listarCatalogo: vi.fn(),
    listarCategoriasCatalogo: vi.fn(),
    obtenerProductoCatalogo: vi.fn(),
  };
});

const obtenerSimulado = vi.mocked(obtenerProductoCatalogo);
const DESCRIPTOR_SHARE = Object.getOwnPropertyDescriptor(navigator, 'share');
const DESCRIPTOR_PORTAPAPELES = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function definirEnNavegador(nombre: 'share' | 'clipboard', valor: unknown) {
  Object.defineProperty(navigator, nombre, { value: valor, configurable: true, writable: true });
}

function variantes() {
  return screen.getByRole('group', { name: 'Variantes' });
}

function fotoGrande() {
  return screen.getAllByRole('img', { name: 'Toalla de baño' })[0];
}

describe('fotosParaVariante', function () {
  it('prefiere las fotos de la variante y si no tiene usa las generales', function () {
    expect(
      fotosParaVariante(DETALLE_TOALLA.fotos, 8).map(function (foto) {
        return foto.url;
      }),
    ).toEqual(['/azul.webp', '/azul-2.webp']);
    expect(
      fotosParaVariante(DETALLE_TOALLA.fotos, 9).map(function (foto) {
        return foto.url;
      }),
    ).toEqual(['/general.webp']);
    expect(fotosParaVariante(DETALLE_TOALLA.fotos, null)).toHaveLength(3);
  });
});

describe('PaginaProductoCatalogo', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    obtenerSimulado.mockImplementation(function (id) {
      return Promise.resolve(id === 1 ? DETALLE_ESCOBA : DETALLE_TOALLA);
    });
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([]);
    vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([TOALLA_CATALOGO]));
  });

  afterEach(function () {
    if (DESCRIPTOR_SHARE) {
      Object.defineProperty(navigator, 'share', DESCRIPTOR_SHARE);
    } else {
      Reflect.deleteProperty(navigator, 'share');
    }
    if (DESCRIPTOR_PORTAPAPELES) {
      Object.defineProperty(navigator, 'clipboard', DESCRIPTOR_PORTAPAPELES);
    }
  });

  it('muestra nombre, código, precio, descripción con saltos de línea y título', async function () {
    renderizarComo(null, '/catalogo/7');

    expect(await screen.findByRole('heading', { name: 'Toalla de baño' })).toBeInTheDocument();
    expect(screen.getByText('P-007')).toBeInTheDocument();
    expect(screen.getByText('$ 22.000')).toBeInTheDocument();
    expect(screen.getByText(/Algodón 100 %/)).toHaveClass('whitespace-pre-line');
    expect(document.title).toBe('Toalla de baño · Almacenity');
    expect(screen.getByRole('button', { name: 'Añadir al carrito' })).toBeEnabled();
  });

  it('selecciona la primera variante disponible y deshabilita las agotadas', async function () {
    renderizarComo(null, '/catalogo/7');
    await screen.findByRole('heading', { name: 'Toalla de baño' });

    const blanca = within(variantes()).getByRole('button', { name: /Blanca/ });
    expect(blanca).toBeDisabled();
    expect(blanca).toHaveTextContent('Agotada');
    expect(within(variantes()).getByRole('button', { name: /Azul/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getAllByText('Disponible: 2')).toHaveLength(2);
  });

  it('la galería muestra las fotos de la variante elegida y cambia con ella', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/7');
    await screen.findByRole('heading', { name: 'Toalla de baño' });

    expect(fotoGrande()).toHaveAttribute('src', '/azul.webp');
    await usuario.click(screen.getByRole('button', { name: 'Ver foto 2 de 2' }));
    expect(fotoGrande()).toHaveAttribute('src', '/azul-2.webp');

    await usuario.click(within(variantes()).getByRole('button', { name: /Gris/ }));

    expect(fotoGrande()).toHaveAttribute('src', '/general.webp');
    expect(screen.queryByRole('list', { name: 'Fotos' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Disponible: 18')).toHaveLength(2);
  });

  it('un producto sin variantes no muestra selector y usa un recuadro si no tiene fotos', async function () {
    renderizarComo(null, '/catalogo/1');

    expect(await screen.findByRole('heading', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Variantes' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Escoba plástica sin foto' })).toBeInTheDocument();
    expect(screen.getByText('Disponible: 40')).toBeInTheDocument();
  });

  it('compartir usa navigator.share con título y URL', async function () {
    const compartir = vi.fn().mockResolvedValue(undefined);
    definirEnNavegador('share', compartir);
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/7');
    await screen.findByRole('heading', { name: 'Toalla de baño' });

    await usuario.click(screen.getByRole('button', { name: 'Compartir' }));

    expect(compartir).toHaveBeenCalledWith({ title: 'Toalla de baño', url: window.location.href });
  });

  it('sin navigator.share copia el enlace al portapapeles y avisa', async function () {
    const usuario = userEvent.setup();
    definirEnNavegador('share', undefined);
    const escribir = vi.fn().mockResolvedValue(undefined);
    definirEnNavegador('clipboard', { writeText: escribir });
    renderizarComo(null, '/catalogo/7');
    await screen.findByRole('heading', { name: 'Toalla de baño' });

    await usuario.click(screen.getByRole('button', { name: 'Compartir' }));

    expect(await screen.findByText('Enlace copiado')).toBeInTheDocument();
    expect(escribir).toHaveBeenCalledWith(window.location.href);
  });

  it('sin share ni portapapeles muestra el enlace para copiarlo a mano', async function () {
    const usuario = userEvent.setup();
    definirEnNavegador('share', undefined);
    definirEnNavegador('clipboard', undefined);
    renderizarComo(null, '/catalogo/7');
    await screen.findByRole('heading', { name: 'Toalla de baño' });

    await usuario.click(screen.getByRole('button', { name: 'Compartir' }));

    expect(screen.getByLabelText('Copia este enlace para compartirlo')).toHaveValue(
      window.location.href,
    );
  });

  it('un 404 muestra que el producto ya no está disponible', async function () {
    obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['El producto no existe']));
    renderizarComo(null, '/catalogo/99');

    expect(await screen.findByText('Este producto ya no está disponible')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
  });

  it('"Volver al catálogo" conserva los filtros con los que se llegó', async function () {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(null, '/catalogo?busqueda=toa&categoria=3');

    await usuario.click(await screen.findByRole('link', { name: 'Toalla de baño' }));
    await screen.findByRole('heading', { name: 'Toalla de baño' });
    const volver = screen.getByRole('link', { name: 'Volver al catálogo' });
    expect(volver).toHaveAttribute('href', '/catalogo?busqueda=toa&categoria=3');

    await usuario.click(volver);

    await waitFor(function () {
      expect(enrutador.state.location.search).toBe('?busqueda=toa&categoria=3');
    });
  });

  it('entrando directo, "Volver al catálogo" lleva al catálogo sin filtros', async function () {
    renderizarComo(null, '/catalogo/7');

    expect(await screen.findByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
  });

  describe('añadir al carrito', function () {
    beforeEach(function () {
      localStorage.clear();
    });

    it('añade la variante elegida con la cantidad del selector', async function () {
      const usuario = userEvent.setup();
      renderizarComo(null, '/catalogo/7');
      await screen.findByRole('heading', { name: 'Toalla de baño' });

      await usuario.click(screen.getByRole('button', { name: 'Sumar uno a cantidad' }));
      expect(screen.getByLabelText('Cantidad')).toHaveValue('2');
      expect(screen.getByRole('button', { name: 'Sumar uno a cantidad' })).toBeDisabled();
      await usuario.click(screen.getByRole('button', { name: 'Añadir al carrito' }));

      expect(screen.getByText('Añadido al carrito')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ver carrito' })).toHaveAttribute(
        'href',
        '/catalogo/carrito',
      );
      expect(screen.getByRole('link', { name: 'Carrito, 2 unidades' })).toBeInTheDocument();
      const guardado = JSON.parse(localStorage.getItem(CLAVE_CARRITO) as string) as {
        lineas: {
          varianteId: number;
          cantidad: number;
          variante: string;
          codigoVariante: string;
        }[];
      };
      expect(guardado.lineas).toEqual([
        expect.objectContaining({
          varianteId: 8,
          cantidad: 2,
          variante: 'Azul',
          codigoVariante: 'TOA-AZ',
          precio: 22000,
        }),
      ]);
    });

    it('muestra lo que ya hay en el carrito y avisa cuando se limita al disponible', async function () {
      cargarCarrito([
        crearLineaCarrito({
          varianteId: 8,
          productoId: 7,
          variante: 'Azul',
          disponible: 2,
          cantidad: 2,
        }),
      ]);
      const usuario = userEvent.setup();
      renderizarComo(null, '/catalogo/7');
      await screen.findByRole('heading', { name: 'Toalla de baño' });

      expect(screen.getByText('Ya tienes 2 en el carrito')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Añadir al carrito' }));

      expect(screen.getByText('Solo hay 2 disponibles; tu carrito tiene 2')).toBeInTheDocument();
    });

    it('un producto agotado no se puede añadir', async function () {
      obtenerSimulado.mockResolvedValue({
        ...DETALLE_ESCOBA,
        disponible: 0,
        agotado: true,
        variantes: [{ id: 1, nombre: null, codigo: null, disponible: 0 }],
      });
      renderizarComo(null, '/catalogo/1');
      await screen.findByRole('heading', { name: 'Escoba plástica' });

      expect(screen.getByRole('button', { name: 'Añadir al carrito' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Sumar uno a cantidad' })).toBeDisabled();
      expect(screen.getByLabelText('Cantidad')).toBeDisabled();
    });
  });
});
