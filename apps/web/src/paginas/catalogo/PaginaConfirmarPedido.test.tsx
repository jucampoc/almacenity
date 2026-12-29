import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import type { PedidoCliente, VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, crearPedidoCliente } from '../../api/ventas';
import { CLAVE_CARRITO } from '../../carrito/almacenamiento';
import type { LineaCarrito } from '../../carrito/lineas';
import { CLAVE_IDEMPOTENCIA } from '../../pedidos/claveIdempotencia';
import { cargarCarrito, crearLineaCarrito, renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, crearPedidoCliente: vi.fn() };
});

const listarSimulado = vi.mocked(listarVariantesCarrito);
const crearSimulado = vi.mocked(crearPedidoCliente);
const RUTA = '/catalogo/carrito/confirmar';
const CLIENTE: UsuarioDePrueba = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' };
const ESCOBA = crearLineaCarrito({ cantidad: 3 });
const TOALLA_AZUL = crearLineaCarrito({
  varianteId: 8,
  productoId: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  variante: 'Azul',
  codigoVariante: 'TOA-AZ',
  precio: 22000,
  disponible: 2,
  cantidad: 2,
  fotoMiniatura: '/azul-m.webp',
});
const CORTINA = crearLineaCarrito({
  varianteId: 6,
  productoId: 6,
  codigo: 'P-006',
  nombre: 'Cortina de baño',
  precio: 19900,
});

const PEDIDO: PedidoCliente = {
  mayorista: false,
  id: 4,
  numero: 15,
  estado: 'pendiente',
  fecha: '2026-10-13T15:00:00.000Z',
  nota: 'Entregar en la tarde',
  total: 73700,
  lineas: [
    {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      cantidad: 3,
      precioUnitario: 9900,
      subtotal: 29700,
    },
    {
      varianteId: 8,
      codigo: 'P-007',
      nombre: 'Toalla de baño',
      variante: 'Azul',
      cantidad: 2,
      precioUnitario: 22000,
      subtotal: 44000,
    },
  ],
};

function aVariante(linea: LineaCarrito, cambios: Partial<VarianteCarrito> = {}): VarianteCarrito {
  return {
    varianteId: linea.varianteId,
    productoId: linea.productoId,
    codigo: linea.codigo,
    nombre: linea.nombre,
    variante: linea.variante,
    codigoVariante: linea.codigoVariante,
    precio: linea.precio,
    precioNormal: linea.precio,
    descuentoPorcentaje: null,
    disponible: linea.disponible,
    fotoMiniatura: linea.fotoMiniatura,
    ...cambios,
  };
}

function conflicto(message: string, lineas: unknown[]): ErrorApi {
  return new ErrorApi(409, [message], { statusCode: 409, message, error: 'Conflict', lineas });
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

async function esperarResumen() {
  await screen.findByRole('region', { name: 'Resumen del pedido' });
  await waitFor(function () {
    expect(screen.queryByText('Actualizando tu pedido…')).not.toBeInTheDocument();
  });
  return screen.getByRole('region', { name: 'Resumen del pedido' });
}

function clavesEnviadas(): string[] {
  return crearSimulado.mock.calls.map(function ([solicitud]) {
    return solicitud.claveIdempotencia;
  });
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

describe('PaginaConfirmarPedido', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    listarSimulado.mockReset();
    crearSimulado.mockReset();
    listarSimulado.mockResolvedValue([aVariante(ESCOBA), aVariante(TOALLA_AZUL)]);
  });

  it.each(['disponible', 'no_disponible'] as const)(
    'con la compra central %s no existe la confirmación local: vuelve al carrito (D169)',
    async function (estado) {
      configurarCompra(estado);
      cargarCarrito([ESCOBA]);
      const enrutador = renderizarComo(CLIENTE, RUTA);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/catalogo/carrito');
      });
      expect(crearSimulado).not.toHaveBeenCalled();
    },
  );

  it('sin sesión lleva al inicio de sesión con origen la confirmación', async function () {
    cargarCarrito([ESCOBA]);
    const enrutador = renderizarComo(null, RUTA);

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
    });
    expect(enrutador.state.location.state).toEqual({ origen: RUTA });
  });

  it.each(['encargada', 'distribuidor', 'dueno'] as const)(
    'con sesión de %s vuelve al carrito',
    async function (rol) {
      cargarCarrito([ESCOBA]);
      const enrutador = renderizarComo({ id: 2, nombre: 'Personal', rolPredeterminado: rol }, RUTA);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/catalogo/carrito');
      });
    },
  );

  it('revalida al abrir y muestra el resumen de solo lectura con subtotales y total', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    renderizarComo(CLIENTE, RUTA);

    const resumen = await esperarResumen();

    expect(listarSimulado).toHaveBeenCalledWith([1, 8]);
    expect(document.title).toBe('Confirmar pedido · Almacenity');
    const toalla = within(resumen).getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(normalizar(toalla.textContent)).toContain(`2 × ${normalizar(formatearPesos(22000))}`);
    expect(normalizar(toalla.textContent)).toContain(normalizar(formatearPesos(44000)));
    expect(within(toalla).getByRole('img', { name: 'Toalla de baño' })).toHaveAttribute(
      'src',
      '/azul-m.webp',
    );
    expect(normalizar(resumen.textContent)).toContain(normalizar(formatearPesos(73700)));
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al carrito' })).toHaveAttribute(
      'href',
      '/catalogo/carrito',
    );
  });

  it('envía la solicitud exacta con precioEsperado, la nota y la clave, sin las líneas no disponibles', async function () {
    cargarCarrito([ESCOBA, CORTINA, TOALLA_AZUL]);
    crearSimulado.mockResolvedValue(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    const aviso = screen.getByText('Estos productos no están disponibles y no se incluirán:');
    expect(normalizar(aviso.parentElement?.textContent ?? '')).toContain('Cortina de baño');
    await usuario.type(
      screen.getByLabelText('Indicaciones para la bodega (opcional)'),
      '  Entregar en la tarde ',
    );
    expect(screen.getByText('23/500')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(crearSimulado).toHaveBeenCalledTimes(1);
    const [solicitud] = crearSimulado.mock.calls[0];
    expect(solicitud).toEqual({
      lineas: [
        { varianteId: 1, cantidad: 3, precioEsperado: 9900 },
        { varianteId: 8, cantidad: 2, precioEsperado: 22000 },
      ],
      nota: 'Entregar en la tarde',
      claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
    });
  });

  it('sin nota no envía el campo nota', async function () {
    cargarCarrito([ESCOBA]);
    crearSimulado.mockResolvedValue(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(crearSimulado.mock.calls[0][0]).not.toHaveProperty('nota');
  });

  it('con éxito vacía el carrito, descarta la clave y navega al pedido recibido con el detalle', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    crearSimulado.mockResolvedValue(PEDIDO);
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(await screen.findByRole('heading', { name: 'Pedido #15 recibido' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/catalogo/pedido/15');
    expect(screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' })).toBeInTheDocument();
    expect(screen.getByText('Entregar en la tarde')).toBeInTheDocument();
    expect(localStorage.getItem(CLAVE_CARRITO)).toBeNull();
    expect(sessionStorage.getItem(CLAVE_IDEMPOTENCIA)).toBeNull();
  });

  it('tras crear el pedido invalida el listado de mis pedidos', async function () {
    const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    cargarCarrito([ESCOBA]);
    crearSimulado.mockResolvedValue(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();
    expect(invalidar).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await screen.findByRole('heading', { name: 'Pedido #15 recibido' });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: clavesVentas.misPedidos });
    invalidar.mockRestore();
  });

  it('si la creación falla no invalida mis pedidos', async function () {
    const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    cargarCarrito([ESCOBA]);
    crearSimulado.mockRejectedValue(new ErrorApi(429, ['Demasiados intentos']));
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await screen.findByRole('alert');
    expect(invalidar).not.toHaveBeenCalled();
    invalidar.mockRestore();
  });

  it('muestra "Enviando…" y deshabilita el botón mientras envía', async function () {
    cargarCarrito([ESCOBA]);
    crearSimulado.mockReturnValue(new Promise(function () {}));
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
  });

  it('tras un error de red el reintento usa la misma clave', async function () {
    cargarCarrito([ESCOBA]);
    crearSimulado.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    crearSimulado.mockResolvedValueOnce(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));
    expect(await screen.findByText('No se pudo conectar con el servidor')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await screen.findByRole('heading', { name: 'Pedido #15 recibido' });
    const [primera, segunda] = clavesEnviadas();
    expect(segunda).toBe(primera);
  });

  it('tras un 5xx el reintento usa la misma clave', async function () {
    cargarCarrito([ESCOBA]);
    crearSimulado.mockRejectedValue(new ErrorApi(503, ['No se pudo conectar con el servidor']));
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));
    await screen.findByText('No se pudo conectar con el servidor');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await waitFor(function () {
      expect(crearSimulado).toHaveBeenCalledTimes(2);
    });
    const [primera, segunda] = clavesEnviadas();
    expect(segunda).toBe(primera);
  });

  it('409 de stock muestra cada línea, revalida y ajusta el resumen a lo disponible', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    crearSimulado.mockRejectedValue(
      conflicto('Algunos productos no tienen stock suficiente', [
        {
          varianteId: 8,
          nombre: 'Toalla de baño (Azul)',
          solicitado: 2,
          disponible: 1,
          motivo: 'stock',
        },
      ]),
    );
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();
    listarSimulado.mockResolvedValue([
      aVariante(ESCOBA),
      aVariante(TOALLA_AZUL, { disponible: 1 }),
    ]);

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getByText('Algunos productos no tienen stock suficiente')).toBeVisible();
    expect(within(aviso).getByText('Toalla de baño (Azul): pediste 2, hay 1')).toBeVisible();
    await waitFor(function () {
      expect(listarSimulado).toHaveBeenCalledTimes(2);
    });
    const resumen = await esperarResumen();
    const toalla = within(resumen).getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(normalizar(toalla.textContent)).toContain(`1 × ${normalizar(formatearPesos(22000))}`);
    expect(screen.queryByText(/se limitó a 1/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled();
  });

  it('409 de stock con motivo no disponible lo indica', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    crearSimulado.mockRejectedValue(
      conflicto('Algunos productos no tienen stock suficiente', [
        {
          varianteId: 8,
          nombre: 'Toalla de baño (Azul)',
          solicitado: 2,
          disponible: 0,
          motivo: 'no_disponible',
        },
      ]),
    );
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();
    listarSimulado.mockResolvedValue([aVariante(ESCOBA)]);

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(
      await screen.findByText('Toalla de baño (Azul): ya no está disponible'),
    ).toBeInTheDocument();
  });

  it('409 de precio revalida, muestra el precio anterior y el nuevo, y permite confirmar de nuevo', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    crearSimulado.mockRejectedValueOnce(
      conflicto('El precio de algunos productos cambió', [
        {
          varianteId: 8,
          nombre: 'Toalla de baño (Azul)',
          precioEsperado: 22000,
          precioActual: 23500,
        },
      ]),
    );
    crearSimulado.mockResolvedValueOnce(PEDIDO);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();
    listarSimulado.mockResolvedValue([
      aVariante(ESCOBA),
      aVariante(TOALLA_AZUL, { precio: 23500 }),
    ]);

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getByText('El precio de algunos productos cambió')).toBeVisible();
    expect(normalizar(aviso.textContent)).toContain(
      `Toalla de baño (Azul): antes ${normalizar(formatearPesos(22000))}, ahora ${normalizar(formatearPesos(23500))}`,
    );
    const resumen = await esperarResumen();
    expect(normalizar(resumen.textContent)).toContain(
      normalizar(formatearPesos(3 * 9900 + 2 * 23500)),
    );

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    await screen.findByRole('heading', { name: 'Pedido #15 recibido' });
    expect(crearSimulado.mock.calls[1][0].lineas).toEqual([
      { varianteId: 1, cantidad: 3, precioEsperado: 9900 },
      { varianteId: 8, cantidad: 2, precioEsperado: 23500 },
    ]);
    const [primera, segunda] = clavesEnviadas();
    expect(segunda).not.toBe(primera);
  });

  it.each([
    [
      '403 sin registro de cliente',
      new ErrorApi(403, [
        'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.',
      ]),
      'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.',
    ],
    [
      '429',
      new ErrorApi(429, ['Demasiados intentos. Intenta de nuevo en 60 segundos.']),
      'Demasiados intentos. Intenta de nuevo en 60 segundos.',
    ],
    [
      'un 409 sin líneas',
      new ErrorApi(409, ['La clave de idempotencia ya se usó en otro pedido'], {
        message: 'x',
      }),
      'La clave de idempotencia ya se usó en otro pedido',
    ],
  ])('%s se muestra con ErroresApi', async function (_caso, error, mensaje) {
    cargarCarrito([ESCOBA]);
    crearSimulado.mockRejectedValue(error);
    const usuario = userEvent.setup();
    renderizarComo(CLIENTE, RUTA);
    await esperarResumen();

    await usuario.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
    expect(listarSimulado).toHaveBeenCalledTimes(1);
  });

  it('si ninguna línea está disponible no permite confirmar', async function () {
    cargarCarrito([ESCOBA]);
    listarSimulado.mockResolvedValue([]);
    renderizarComo(CLIENTE, RUTA);

    expect(await screen.findByText('No hay productos disponibles para pedir')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar pedido' })).not.toBeInTheDocument();
  });
});
