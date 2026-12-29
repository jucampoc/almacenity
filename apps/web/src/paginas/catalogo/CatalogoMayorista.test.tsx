import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VarianteCarrito } from '@almacenity/tipos';
import { listarCatalogo } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { emitirTraspasoCompra } from '../../api/compra';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import {
  listarCategoriasMayorista,
  listarProductosMayorista,
  listarVariantesMayorista,
  obtenerCatalogoMayorista,
  obtenerProductoMayorista,
} from '../../api/mayorista';
import {
  CLAVE_CARRITO,
  CLAVE_CARRITO_MAYORISTA,
  serializarCarrito,
} from '../../carrito/almacenamiento';
import {
  cargarCarrito,
  crearLineaCarrito,
  crearPagina,
  DETALLE_ESCOBA,
  ESCOBA_CATALOGO,
  renderizarComo,
} from '../../pruebas/catalogo';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarCatalogo: vi.fn(), listarVariantesCarrito: vi.fn() };
});
vi.mock('../../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});
vi.mock('../../api/compra', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/compra')>();
  return { ...original, emitirTraspasoCompra: vi.fn() };
});
vi.mock('../../api/mayorista', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mayorista')>();
  return {
    ...original,
    listarCategoriasMayorista: vi.fn(),
    listarProductosMayorista: vi.fn(),
    listarVariantesMayorista: vi.fn(),
    obtenerCatalogoMayorista: vi.fn(),
    obtenerProductoMayorista: vi.fn(),
  };
});

const CODIGO = 'a'.repeat(32);
const RUTA = `/mayorista/${CODIGO}`;
const ESCOBA_MAYORISTA = {
  ...ESCOBA_CATALOGO,
  precio: 7000,
  precioNormal: 9900,
  descuentoPorcentaje: 29.29,
};

function varianteMayorista(precio: number): VarianteCarrito {
  return {
    varianteId: 1,
    productoId: 1,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    variante: null,
    codigoVariante: null,
    precio,
    precioNormal: 9900,
    descuentoPorcentaje: null,
    disponible: 40,
    fotoMiniatura: null,
  };
}

function cargarCarritoMayorista(cantidad: number) {
  localStorage.setItem(
    CLAVE_CARRITO_MAYORISTA,
    serializarCarrito([crearLineaCarrito({ precio: 7000, cantidad })]),
  );
}

function texto(elemento: HTMLElement): string {
  return (elemento.textContent ?? '').replace(/\s/g, ' ');
}

describe('catálogo mayorista', function () {
  beforeEach(function () {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
      whatsappBodega: '573132788496',
      comprasDisponibles: true,
      compraCentral: 'disponible',
    });
    vi.mocked(obtenerCatalogoMayorista).mockResolvedValue({ compraMinima: null });
    vi.mocked(listarCategoriasMayorista).mockResolvedValue([]);
    vi.mocked(listarProductosMayorista).mockResolvedValue(crearPagina([ESCOBA_MAYORISTA]));
    vi.mocked(listarVariantesMayorista).mockResolvedValue([varianteMayorista(7000)]);
    vi.mocked(obtenerProductoMayorista).mockResolvedValue({
      ...DETALLE_ESCOBA,
      precio: 7000,
      precioNormal: 9900,
    });
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('muestra los precios mayoristas sin consultar el catálogo público', async function () {
    renderizarComo(null, RUTA);

    expect(await screen.findByRole('heading', { name: 'Catálogo mayorista' })).toBeInTheDocument();
    const enlace = await screen.findByRole('link', { name: 'Escoba plástica' });
    expect(enlace).toHaveAttribute('href', `${RUTA}/1`);
    expect(texto(document.body)).toContain('$ 7.000');
    expect(listarProductosMayorista).toHaveBeenCalledWith(CODIGO, expect.anything());
    expect(listarCatalogo).not.toHaveBeenCalled();
    expect(screen.queryByText(/compra mínima/i)).toBeNull();
  });

  it('con un enlace apagado o cambiado no muestra productos', async function () {
    vi.mocked(obtenerCatalogoMayorista).mockRejectedValue(new ErrorApi(404, ['No disponible']));
    renderizarComo(null, RUTA);

    expect(
      await screen.findByRole('heading', { name: 'Este enlace no está disponible' }),
    ).toBeInTheDocument();
    expect(listarProductosMayorista).not.toHaveBeenCalled();
  });

  it('guarda lo elegido aparte del carrito público', async function () {
    const usuario = userEvent.setup();
    cargarCarrito([crearLineaCarrito({ cantidad: 5 })]);
    const publico = localStorage.getItem(CLAVE_CARRITO);
    renderizarComo(null, `${RUTA}/1`);

    await usuario.click(await screen.findByRole('button', { name: /al carrito/i }));

    await waitFor(function () {
      expect(localStorage.getItem(CLAVE_CARRITO_MAYORISTA)).toContain('7000');
    });
    expect(localStorage.getItem(CLAVE_CARRITO)).toBe(publico);
    expect(screen.queryByRole('button', { name: 'Compartir' })).toBeNull();
  });

  it('por debajo de la compra mínima dice cuánto falta y no deja continuar', async function () {
    vi.mocked(obtenerCatalogoMayorista).mockResolvedValue({ compraMinima: 50000 });
    cargarCarritoMayorista(3);
    renderizarComo(null, `${RUTA}/carrito`);

    expect(await screen.findByRole('button', { name: 'Continuar compra' })).toBeDisabled();
    expect(texto(document.body)).toContain('La compra mínima es de $ 50.000. Te faltan $ 29.000.');
  });

  it('al alcanzar el mínimo continúa la compra con el código del catálogo', async function () {
    const usuario = userEvent.setup();
    const asignar = vi.fn();
    const url = 'https://app.almacenity.prueba/comprar?empresa=bodega#token';
    vi.mocked(emitirTraspasoCompra).mockResolvedValue({
      url,
      venceEn: '2027-01-20T00:00:00.000Z',
    });
    vi.mocked(obtenerCatalogoMayorista).mockResolvedValue({ compraMinima: 21000 });
    cargarCarritoMayorista(3);
    renderizarComo(null, `${RUTA}/carrito`);

    const boton = await screen.findByRole('button', { name: 'Continuar compra' });
    expect(boton).toBeEnabled();
    vi.stubGlobal('location', { assign: asignar });
    await usuario.click(boton);

    expect(emitirTraspasoCompra).toHaveBeenCalledWith({
      lineas: [{ varianteId: 1, cantidad: 3 }],
      codigoMayorista: CODIGO,
    });
    expect(asignar).toHaveBeenCalledWith(url);
  });

  it('sin compra central no ofrece otra forma de comprar', async function () {
    vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({
      whatsappBodega: '573132788496',
      comprasDisponibles: true,
      compraCentral: 'no_configurada',
    });
    cargarCarritoMayorista(3);
    renderizarComo(null, `${RUTA}/carrito`);

    const resumen = await screen.findByRole('region', { name: 'Resumen del carrito' });
    await waitFor(function () {
      expect(within(resumen).getByText(/no se pueden hacer pedidos/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continuar compra' })).toBeNull();
  });
});
