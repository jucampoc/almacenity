import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PedidoCliente, VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { iniciarSesion, obtenerPerfil } from '../../api/seguridad';
import { crearPedidoCliente, listarMisPedidos } from '../../api/ventas';
import { CLAVE_CARRITO } from '../../carrito/almacenamiento';
import { cargarCarrito, crearLineaCarrito, renderizarConProveedor } from '../../pruebas/catalogo';
import { crearPaginaPedidos, crearResumen } from '../../pruebas/pedidos';
import { crearPerfil, usuarioSesion } from '../../pruebas/sesion';
import { guardarToken, leerToken } from '../../sesion/almacenamiento';

vi.mock('../../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, iniciarSesion: vi.fn(), obtenerPerfil: vi.fn() };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, crearPedidoCliente: vi.fn(), listarMisPedidos: vi.fn() };
});

const ESCOBA = crearLineaCarrito({ cantidad: 3 });
const VARIANTE: VarianteCarrito = {
  varianteId: ESCOBA.varianteId,
  productoId: ESCOBA.productoId,
  codigo: ESCOBA.codigo,
  nombre: ESCOBA.nombre,
  variante: ESCOBA.variante,
  codigoVariante: ESCOBA.codigoVariante,
  precio: ESCOBA.precio,
  precioNormal: ESCOBA.precio,
  descuentoPorcentaje: null,
  disponible: ESCOBA.disponible,
  fotoMiniatura: ESCOBA.fotoMiniatura,
};
const CLIENTE = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' as const };
const PEDIDO: PedidoCliente = {
  id: 4,
  numero: 15,
  estado: 'pendiente',
  fecha: '2026-10-13T15:00:00.000Z',
  nota: null,
  total: 29700,
  lineas: [
    {
      varianteId: ESCOBA.varianteId,
      codigo: ESCOBA.codigo,
      nombre: ESCOBA.nombre,
      variante: null,
      cantidad: 3,
      precioUnitario: 9900,
      subtotal: 29700,
    },
  ],
};

function zonaResumen() {
  return screen.getByRole('region', { name: 'Resumen del carrito' });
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

describe('pedido de cliente desde el carrito', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(listarVariantesCarrito).mockReset();
    vi.mocked(listarVariantesCarrito).mockResolvedValue([VARIANTE]);
    vi.mocked(iniciarSesion).mockReset();
    vi.mocked(obtenerPerfil).mockReset();
    vi.mocked(crearPedidoCliente).mockReset();
    vi.mocked(listarMisPedidos).mockReset();
  });

  it('el visitante inicia sesión, vuelve al carrito, genera el pedido y lo ve en la confirmación y en "Mis pedidos"', async function () {
    cargarCarrito([ESCOBA]);
    vi.mocked(iniciarSesion).mockResolvedValue({
      tokenAcceso: 'token.cliente',
      usuario: usuarioSesion(CLIENTE),
    });
    vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(CLIENTE));
    vi.mocked(crearPedidoCliente).mockResolvedValue(PEDIDO);
    vi.mocked(listarMisPedidos).mockResolvedValue(
      crearPaginaPedidos([crearResumen({ numero: 15, total: 29700, unidades: 3, lineas: 1 })]),
    );
    const usuario = userEvent.setup();
    const enrutador = renderizarConProveedor('/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    expect(screen.queryByText(/whatsapp/i)).not.toBeInTheDocument();

    await usuario.click(within(zonaResumen()).getByRole('link', { name: 'Iniciar sesión' }));
    await usuario.type(screen.getByLabelText('Teléfono'), '3000000004');
    await usuario.type(screen.getByLabelText('Contraseña'), 'clave-cliente');
    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));

    const generar = await screen.findByRole('button', { name: 'Generar pedido' });
    expect(enrutador.state.location.pathname).toBe('/catalogo/carrito');
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('3');
    expect(screen.queryByText(/whatsapp/i)).not.toBeInTheDocument();

    await usuario.click(generar);
    await usuario.click(await screen.findByRole('button', { name: 'Confirmar pedido' }));

    expect(await screen.findByRole('heading', { name: 'Pedido #15 recibido' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/catalogo/pedido/15');
    expect(crearPedidoCliente).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(CLAVE_CARRITO)).toBeNull();

    await act(async function () {
      await enrutador.navigate('/mis-pedidos');
    });

    expect(await screen.findByRole('link', { name: /^Pedido #15,/ })).toBeInTheDocument();
  });

  it('el personal cierra sesión desde el carrito y queda listo para entrar como cliente, con el carrito intacto', async function () {
    cargarCarrito([ESCOBA]);
    guardarToken('token.personal');
    vi.mocked(obtenerPerfil).mockResolvedValue(
      crearPerfil({ id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' }),
    );
    const carritoAntes = localStorage.getItem(CLAVE_CARRITO);
    const usuario = userEvent.setup();
    const enrutador = renderizarConProveedor('/catalogo/carrito');

    await usuario.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));

    const iniciar = await within(zonaResumen()).findByRole('link', { name: 'Iniciar sesión' });
    expect(within(zonaResumen()).getByRole('link', { name: 'Crear cuenta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar pedido' })).not.toBeInTheDocument();
    expect(leerToken()).toBeNull();
    expect(localStorage.getItem(CLAVE_CARRITO)).toBe(carritoAntes);

    await usuario.click(iniciar);

    expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
    expect(enrutador.state.location.state).toEqual({ origen: '/catalogo/carrito' });
  });
});
