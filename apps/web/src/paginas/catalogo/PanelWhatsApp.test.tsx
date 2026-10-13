import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import type { LineaCarrito } from '../../carrito/lineas';
import { cargarCarrito, crearLineaCarrito, renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

vi.mock('../../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

const listarSimulado = vi.mocked(listarVariantesCarrito);
const configuracionSimulada = vi.mocked(obtenerConfiguracionPublica);
const DESCRIPTOR_PORTAPAPELES = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const ESCOBA = crearLineaCarrito({ cantidad: 1 });
const TOALLA = crearLineaCarrito({
  varianteId: 8,
  productoId: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  variante: 'Azul',
  codigoVariante: 'TOA-AZ',
  precio: 22000,
  disponible: 2,
  cantidad: 2,
});

function aVariantes(lineas: LineaCarrito[]): VarianteCarrito[] {
  return lineas.map(function (linea) {
    return {
      varianteId: linea.varianteId,
      productoId: linea.productoId,
      codigo: linea.codigo,
      nombre: linea.nombre,
      variante: linea.variante,
      codigoVariante: linea.codigoVariante,
      precio: linea.precio,
      disponible: linea.disponible,
      fotoMiniatura: linea.fotoMiniatura,
    };
  });
}

async function abrirPanel(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(await screen.findByRole('button', { name: 'Enviar pedido por WhatsApp' }));
  return screen.getByRole('region', { name: 'Enviar pedido por WhatsApp' });
}

function vistaPrevia() {
  return screen.getByLabelText('Vista previa del mensaje');
}

describe('Enviar pedido por WhatsApp', function () {
  beforeEach(function () {
    localStorage.clear();
    listarSimulado.mockReset();
    configuracionSimulada.mockReset();
    configuracionSimulada.mockResolvedValue({ whatsappBodega: '573132788496' });
    listarSimulado.mockResolvedValue(aVariantes([TOALLA, ESCOBA]));
    cargarCarrito([TOALLA, ESCOBA]);
  });

  afterEach(function () {
    if (DESCRIPTOR_PORTAPAPELES) {
      Object.defineProperty(navigator, 'clipboard', DESCRIPTOR_PORTAPAPELES);
    }
  });

  it('sin número de la bodega no aparece el botón', async function () {
    configuracionSimulada.mockResolvedValue({ whatsappBodega: null });
    renderizarComo(null, '/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });

    await waitFor(function () {
      expect(configuracionSimulada).toHaveBeenCalled();
    });
    expect(screen.queryByRole('button', { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  it('preparar revalida y sin cambios muestra la vista previa y el enlace de wa.me', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);
    expect(
      within(panel).getByText(
        'Este mensaje no reserva los productos. Para reservarlos, crea tu cuenta o inicia sesión.',
      ),
    ).toBeInTheDocument();
    await usuario.type(within(panel).getByLabelText('Tu nombre (opcional)'), 'Ana Pérez');
    const llamadasAntes = listarSimulado.mock.calls.length;

    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));

    const mensaje = (await screen.findByLabelText('Vista previa del mensaje')).textContent ?? '';
    expect(listarSimulado.mock.calls.length).toBe(llamadasAntes + 1);
    expect(mensaje.split('\n')[0]).toBe('Hola, soy Ana Pérez y quiero hacer este pedido:');
    expect(mensaje).toContain('1. P-007 · TOA-AZ · Toalla de baño (Azul)');
    expect(mensaje).toContain('   2 × $ 22.000 = $ 44.000');
    expect(mensaje).toContain('*Total: $ 53.900*');
    const enlace = within(panel).getByRole('link', { name: 'Abrir WhatsApp' });
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
    const href = enlace.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/573132788496?text=')).toBe(true);
    expect(decodeURIComponent(href.split('?text=')[1])).toBe(mensaje);
  });

  it('con cambios los muestra y no genera la vista previa hasta volver a preparar', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);
    await waitFor(function () {
      expect(screen.queryByText('Actualizando tu carrito…')).not.toBeInTheDocument();
    });
    const nuevaToalla = { ...TOALLA, precio: 23000 };
    listarSimulado.mockResolvedValue(aVariantes([nuevaToalla, ESCOBA]));

    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));

    expect(
      await within(panel).findByText('Revisa los cambios y vuelve a preparar el mensaje.'),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(/el precio de Toalla de baño \(Azul\) cambió/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Vista previa del mensaje')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'Abrir WhatsApp' })).not.toBeInTheDocument();

    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));

    expect(await screen.findByLabelText('Vista previa del mensaje')).toHaveTextContent(
      '2 × $ 23.000 = $ 46.000',
    );
    expect(within(panel).queryByText(/Revisa los cambios/)).not.toBeInTheDocument();
  });

  it('copia el mensaje al portapapeles y avisa', async function () {
    const usuario = userEvent.setup();
    const escribir = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: escribir },
      configurable: true,
    });
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);
    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));
    const mensaje = (await screen.findByLabelText('Vista previa del mensaje')).textContent;

    await usuario.click(within(panel).getByRole('button', { name: 'Copiar mensaje' }));

    expect(await within(panel).findByText('Mensaje copiado')).toBeInTheDocument();
    expect(escribir).toHaveBeenCalledWith(mensaje);
  });

  it('sin portapapeles muestra el mensaje para copiarlo a mano', async function () {
    const usuario = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);
    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));
    const mensaje = (await screen.findByLabelText('Vista previa del mensaje')).textContent;

    await usuario.click(within(panel).getByRole('button', { name: 'Copiar mensaje' }));

    expect(within(panel).getByLabelText('Mensaje para copiar')).toHaveValue(mensaje);
  });

  it('cambiar una cantidad invalida la vista previa', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);
    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));
    await screen.findByLabelText('Vista previa del mensaje');

    const escoba = screen.getByRole('listitem', { name: 'Escoba plástica' });
    await usuario.click(within(escoba).getByRole('button', { name: /Sumar uno/ }));

    expect(screen.queryByLabelText('Vista previa del mensaje')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'Abrir WhatsApp' })).not.toBeInTheDocument();
  });

  it('también está disponible con sesión de cliente y precarga su nombre', async function () {
    const usuario = userEvent.setup();
    renderizarComo({ id: 9, nombre: 'Cliente Uno', rol: 'cliente' }, '/catalogo/carrito');

    const panel = await abrirPanel(usuario);

    expect(within(panel).getByLabelText('Tu nombre (opcional)')).toHaveValue('Cliente Uno');
    expect(screen.getByRole('button', { name: 'Generar pedido, próximamente' })).toBeDisabled();
  });

  it('el carrito no se vacía al preparar el mensaje', async function () {
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    const panel = await abrirPanel(usuario);

    await usuario.click(within(panel).getByRole('button', { name: 'Preparar mensaje' }));
    await screen.findByLabelText('Vista previa del mensaje');

    expect(vistaPrevia()).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' })).toBeInTheDocument();
  });
});
