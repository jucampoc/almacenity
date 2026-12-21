import type { EstadoCompraCentral } from '@almacenity/tipos';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { obtenerPerfil } from '../../api/seguridad';
import { crearPedidoCliente, listarMisPedidos } from '../../api/ventas';
import { CLAVE_CARRITO } from '../../carrito/almacenamiento';
import { cargarCarrito, crearLineaCarrito, renderizarConProveedor } from '../../pruebas/catalogo';
import { crearPerfil } from '../../pruebas/sesion';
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
  return { ...original, obtenerPerfil: vi.fn() };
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
    vi.mocked(obtenerPerfil).mockReset();
    vi.mocked(crearPedidoCliente).mockReset();
    vi.mocked(listarMisPedidos).mockReset();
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
