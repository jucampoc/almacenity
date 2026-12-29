import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PedidoCliente, VarianteCarrito } from '@almacenity/tipos';
import {
  listarCatalogo,
  listarCategoriasCatalogo,
  listarVariantesCarrito,
  obtenerProductoCatalogo,
} from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { crearPedidoCliente } from '../../api/ventas';
import { leerCarrito } from '../../carrito/almacenamiento';
import {
  cargarCarrito,
  crearLineaCarrito,
  crearPagina,
  DETALLE_ESCOBA,
  ESCOBA_CATALOGO,
  renderizarComo,
  TOALLA_CATALOGO,
} from '../../pruebas/catalogo';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return {
    ...original,
    listarCatalogo: vi.fn(),
    listarCategoriasCatalogo: vi.fn(),
    obtenerProductoCatalogo: vi.fn(),
    listarVariantesCarrito: vi.fn(),
  };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, crearPedidoCliente: vi.fn() };
});

const CLIENTE: UsuarioDePrueba = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' };
const ESCOBA_REBAJADA = {
  ...ESCOBA_CATALOGO,
  precio: 8415,
  precioNormal: 9900,
  descuentoPorcentaje: 15,
};

function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function variante(cambios: Partial<VarianteCarrito> = {}): VarianteCarrito {
  return {
    varianteId: 1,
    productoId: 1,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    variante: null,
    codigoVariante: null,
    precio: 8415,
    precioNormal: 9900,
    descuentoPorcentaje: 15,
    disponible: 40,
    fotoMiniatura: null,
    ...cambios,
  };
}

function conflictoPrecio(precioEsperado: number, precioActual: number): ErrorApi {
  const message = 'El precio de algunos productos cambió';
  return new ErrorApi(409, [message], {
    statusCode: 409,
    message,
    error: 'Conflict',
    lineas: [{ varianteId: 1, nombre: 'Escoba plástica', precioEsperado, precioActual }],
  });
}

const PEDIDO: PedidoCliente = {
  mayorista: false,
  id: 4,
  numero: 15,
  estado: 'pendiente',
  fecha: '2026-11-20T15:00:00.000Z',
  nota: null,
  total: 16830,
  lineas: [
    {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      cantidad: 2,
      precioUnitario: 8415,
      subtotal: 16830,
    },
  ],
};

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

describe('descuentos en el catálogo, el carrito y la confirmación', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([ESCOBA_REBAJADA, TOALLA_CATALOGO]));
    vi.mocked(listarCategoriasCatalogo).mockResolvedValue([]);
    vi.mocked(listarVariantesCarrito).mockReset();
    vi.mocked(listarVariantesCarrito).mockResolvedValue([variante()]);
    vi.mocked(crearPedidoCliente).mockReset();
  });

  it('la tarjeta muestra el precio final, el normal tachado y el porcentaje; sin descuento no cambia', async function () {
    renderizarComo(null, '/catalogo');
    const lista = await screen.findByRole('list', { name: 'Productos' });
    const [escoba, toalla] = within(lista).getAllByRole('listitem');

    expect(normalizar(escoba.textContent)).toContain('$ 8.415');
    expect(normalizar(escoba.querySelector('s')?.textContent)).toBe('$ 9.900');
    expect(within(escoba).getByText(/15 %/)).toHaveTextContent('Descuento de -15 %');
    expect(normalizar(toalla.textContent)).toContain('$ 22.000');
    expect(toalla.querySelector('s')).toBeNull();
    expect(within(toalla).queryByText(/Descuento de/)).not.toBeInTheDocument();
  });

  it('"Añadir" guarda en el carrito el precio final', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo');

    await usuario.click(
      await screen.findByRole('button', { name: 'Añadir Escoba plástica al carrito' }),
    );

    expect(leerCarrito()).toEqual([expect.objectContaining({ varianteId: 1, precio: 8415 })]);
  });

  it('el detalle muestra el precio final como principal con el normal tachado', async function () {
    vi.mocked(obtenerProductoCatalogo).mockResolvedValue({
      ...DETALLE_ESCOBA,
      precio: 8415,
      precioNormal: 9900,
      descuentoPorcentaje: 15,
    });
    renderizarComo(null, '/catalogo/1');

    await screen.findByRole('heading', { level: 1, name: 'Escoba plástica' });
    const tachado = document.querySelector('main s');
    expect(normalizar(tachado?.textContent)).toBe('$ 9.900');
    expect(screen.getByText(/15 %/)).toHaveTextContent('Descuento de -15 %');
    expect(normalizar(document.querySelector('main')?.textContent)).toContain('$ 8.415');
  });

  it('si el descuento aparece antes de confirmar, el carrito informa el cambio y usa el precio final', async function () {
    cargarCarrito([crearLineaCarrito({ precio: 9900, cantidad: 2 })]);
    renderizarComo(CLIENTE, '/catalogo/carrito');

    const aviso = await screen.findByText('Actualizamos tu carrito:');
    expect(normalizar(aviso.parentElement?.textContent)).toContain(
      'el precio de Escoba plástica cambió de $ 9.900 a $ 8.415',
    );
    expect(
      normalizar(screen.getByRole('region', { name: 'Resumen del carrito' }).textContent),
    ).toContain('Total $ 16.830');
    expect(leerCarrito()[0]).toEqual(expect.objectContaining({ precio: 8415, cantidad: 2 }));
    expect(leerCarrito()[0]).not.toHaveProperty('precioNormal');
    expect(leerCarrito()[0]).not.toHaveProperty('descuentoPorcentaje');
  });

  it('la confirmación envía el precio final y crea el pedido con él', async function () {
    cargarCarrito([crearLineaCarrito({ precio: 8415, cantidad: 2 })]);
    vi.mocked(crearPedidoCliente).mockResolvedValue(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, '/catalogo/carrito/confirmar');

    await screen.findByRole('region', { name: 'Resumen del pedido' });
    await waitFor(function () {
      expect(screen.queryByText('Actualizando tu pedido…')).not.toBeInTheDocument();
    });
    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(await screen.findByRole('heading', { name: 'Pedido #15 recibido' })).toBeInTheDocument();
    expect(vi.mocked(crearPedidoCliente).mock.calls[0][0].lineas).toEqual([
      { varianteId: 1, cantidad: 2, precioEsperado: 8415 },
    ]);
  });

  it('si el descuento se retira antes de confirmar, informa el cambio y exige revisar el total', async function () {
    cargarCarrito([crearLineaCarrito({ precio: 8415, cantidad: 2 })]);
    vi.mocked(crearPedidoCliente)
      .mockRejectedValueOnce(conflictoPrecio(8415, 9900))
      .mockResolvedValueOnce({ ...PEDIDO, total: 19800 });
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, '/catalogo/carrito/confirmar');
    await screen.findByRole('region', { name: 'Resumen del pedido' });
    await waitFor(function () {
      expect(screen.queryByText('Actualizando tu pedido…')).not.toBeInTheDocument();
    });
    vi.mocked(listarVariantesCarrito).mockResolvedValue([
      variante({ precio: 9900, descuentoPorcentaje: null }),
    ]);

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    const aviso = await screen.findByRole('alert');
    expect(normalizar(aviso.textContent)).toContain(
      'Escoba plástica: antes $ 8.415, ahora $ 9.900',
    );
    await waitFor(function () {
      expect(
        normalizar(screen.getByRole('region', { name: 'Resumen del pedido' }).textContent),
      ).toContain('$ 19.800');
    });
    expect(crearPedidoCliente).toHaveBeenCalledTimes(1);

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await screen.findByRole('heading', { name: 'Pedido #15 recibido' });
    expect(vi.mocked(crearPedidoCliente).mock.calls[1][0].lineas).toEqual([
      { varianteId: 1, cantidad: 2, precioEsperado: 9900 },
    ]);
  });
});
