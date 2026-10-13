import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { obtenerConfiguracionPublica } from '../../api/configuracion';
import { CLAVE_CARRITO } from '../../carrito/almacenamiento';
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
vi.mocked(obtenerConfiguracionPublica).mockResolvedValue({ whatsappBodega: null });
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
});

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function sinCambios(lineas: (typeof ESCOBA)[]): VarianteCarrito[] {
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

function resumen() {
  return normalizar(screen.getByRole('region', { name: 'Resumen del carrito' }).textContent);
}

describe('PaginaCarrito', function () {
  beforeEach(function () {
    localStorage.clear();
    listarSimulado.mockReset();
    listarSimulado.mockImplementation(function () {
      return Promise.resolve(sinCambios([ESCOBA, TOALLA_AZUL]));
    });
  });

  it('vacío muestra el aviso con enlace al catálogo y no consulta la api', async function () {
    renderizarComo(null, '/catalogo/carrito');

    expect(await screen.findByText('Tu carrito está vacío')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
    expect(listarSimulado).not.toHaveBeenCalled();
    expect(document.title).toBe('Carrito · Almacenity');
  });

  it('revalida al abrir y muestra los cambios; la línea desaparecida queda fuera del total', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    listarSimulado.mockResolvedValue(sinCambios([{ ...ESCOBA, precio: 10500 }]));
    renderizarComo(null, '/catalogo/carrito');

    const aviso = await screen.findByText('Actualizamos tu carrito:');
    expect(listarSimulado).toHaveBeenCalledWith([1, 8]);
    const cambios = normalizar(aviso.parentElement?.textContent ?? '');
    expect(cambios).toContain('el precio de Escoba plástica cambió de $ 9.900 a $ 10.500');
    expect(cambios).toContain('Toalla de baño (Azul) ya no está disponible');

    const toalla = screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(toalla).toHaveClass('opacity-60');
    expect(within(toalla).getByText('Ya no está disponible')).toBeInTheDocument();
    expect(within(toalla).queryByRole('button', { name: /Sumar uno/ })).not.toBeInTheDocument();
    expect(
      within(toalla).getByRole('button', { name: 'Quitar Toalla de baño (Azul)' }),
    ).toBeInTheDocument();
    expect(resumen()).toContain('3 unidades');
    expect(resumen()).toContain('Total $ 31.500');
  });

  it('muestra cada línea con precio, código, cantidad y subtotal, y permite cambiar y quitar', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    const escoba = await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await waitFor(function () {
      expect(screen.queryByText('Actualizando tu carrito…')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Actualizamos tu carrito:')).not.toBeInTheDocument();

    const toalla = screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(normalizar(toalla.textContent)).toContain('P-007 · TOA-AZ');
    expect(normalizar(toalla.textContent)).toContain('$ 22.000 c/u');
    expect(normalizar(toalla.textContent)).toContain('$ 44.000');
    expect(within(toalla).getByRole('button', { name: /Sumar uno/ })).toBeDisabled();
    expect(resumen()).toContain('5 unidades');
    expect(resumen()).toContain('Total $ 73.700');

    await usuario.click(within(escoba).getByRole('button', { name: /Sumar uno/ }));
    expect(within(escoba).getByLabelText('Cantidad de Escoba plástica')).toHaveValue('4');
    expect(resumen()).toContain('Total $ 83.600');

    await usuario.click(screen.getByRole('button', { name: 'Quitar Escoba plástica' }));

    expect(screen.queryByRole('listitem', { name: 'Escoba plástica' })).not.toBeInTheDocument();
    expect(resumen()).toContain('Total $ 44.000');
    expect(localStorage.getItem(CLAVE_CARRITO)).not.toContain('Escoba');
  });

  it('vaciar el carrito pide confirmación dentro de la página', async function () {
    cargarCarrito([ESCOBA]);
    const usuario = userEvent.setup();
    renderizarComo(null, '/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });

    await usuario.click(screen.getByRole('button', { name: 'Vaciar carrito' }));
    const confirmacion = screen.getByRole('alertdialog');
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('listitem', { name: 'Escoba plástica' })).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Vaciar carrito' }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(screen.getByText('Tu carrito está vacío')).toBeInTheDocument();
    expect(localStorage.getItem(CLAVE_CARRITO)).toBeNull();
  });

  it('sin sesión ofrece iniciar sesión con origen el carrito y no ofrece generar pedido', async function () {
    cargarCarrito([ESCOBA]);
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(null, '/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });

    expect(screen.queryByRole('button', { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generar pedido/ })).not.toBeInTheDocument();

    const zonaResumen = screen.getByRole('region', { name: 'Resumen del carrito' });
    await usuario.click(within(zonaResumen).getByRole('link', { name: 'Iniciar sesión' }));

    expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
    expect(enrutador.state.location.state).toEqual({ origen: '/catalogo/carrito' });
  });

  it('sin sesión "Crear cuenta" lleva al registro con origen el carrito', async function () {
    cargarCarrito([ESCOBA]);
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(null, '/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });

    const zonaResumen = screen.getByRole('region', { name: 'Resumen del carrito' });
    await usuario.click(within(zonaResumen).getByRole('link', { name: 'Crear cuenta' }));

    expect(enrutador.state.location.pathname).toBe('/registro');
    expect(enrutador.state.location.state).toEqual({ origen: '/catalogo/carrito' });
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
  });

  it('con sesión de cliente "Generar pedido" está habilitado y lleva a la confirmación', async function () {
    cargarCarrito([ESCOBA]);
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(
      { id: 9, nombre: 'Cliente Uno', rol: 'cliente' },
      '/catalogo/carrito',
    );
    await screen.findByRole('listitem', { name: 'Escoba plástica' });

    const boton = screen.getByRole('button', { name: 'Generar pedido' });
    expect(boton).toBeEnabled();
    expect(
      within(screen.getByRole('region', { name: 'Resumen del carrito' })).queryByRole('link', {
        name: 'Iniciar sesión',
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).not.toBeInTheDocument();

    await usuario.click(boton);

    expect(enrutador.state.location.pathname).toBe('/catalogo/carrito/confirmar');
  });

  it('con sesión de cliente "Generar pedido" queda deshabilitado si ninguna línea está disponible', async function () {
    cargarCarrito([ESCOBA, TOALLA_AZUL]);
    listarSimulado.mockResolvedValue([]);
    renderizarComo({ id: 9, nombre: 'Cliente Uno', rol: 'cliente' }, '/catalogo/carrito');

    await waitFor(function () {
      expect(screen.getAllByText('Ya no está disponible')).toHaveLength(2);
    });
    expect(screen.getByRole('button', { name: 'Generar pedido' })).toBeDisabled();
  });

  it.each(['encargada', 'distribuidor', 'empacador', 'dueno'] as const)(
    'con sesión de %s no aparece "Generar pedido"',
    async function (rol) {
      cargarCarrito([ESCOBA]);
      renderizarComo({ id: 2, nombre: 'Personal', rol }, '/catalogo/carrito');
      await screen.findByRole('listitem', { name: 'Escoba plástica' });

      expect(screen.queryByRole('button', { name: /Generar pedido/ })).not.toBeInTheDocument();
    },
  );
});

describe('encabezado del catálogo', function () {
  beforeEach(function () {
    localStorage.clear();
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(sinCambios([crearLineaCarrito({ disponible: 200 })]));
  });

  it('muestra las unidades del carrito y enlaza a la página del carrito', async function () {
    cargarCarrito([crearLineaCarrito({ cantidad: 1 })]);
    renderizarComo(null, '/catalogo/carrito');

    const carrito = await screen.findByRole('link', { name: 'Carrito, 1 unidad' });
    expect(carrito).toHaveAttribute('href', '/catalogo/carrito');
    expect(within(carrito).getByText('1')).toHaveAttribute('aria-hidden', 'true');
  });

  it('muestra 99+ con el texto accesible completo', async function () {
    cargarCarrito([crearLineaCarrito({ cantidad: 150, disponible: 200 })]);
    renderizarComo(null, '/catalogo/carrito');

    const carrito = await screen.findByRole('link', { name: 'Carrito, 150 unidades' });
    expect(within(carrito).getByText('99+')).toBeInTheDocument();
  });

  it('con sesión de cliente muestra "Mis pedidos" junto a "Mi panel"', async function () {
    renderizarComo({ id: 9, nombre: 'Cliente Uno', rol: 'cliente' }, '/catalogo/carrito');

    const enlace = await screen.findByRole('link', { name: 'Mis pedidos' });
    expect(enlace).toHaveAttribute('href', '/mis-pedidos');
    expect(enlace.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument();
  });

  it.each([
    ['sin sesión', null],
    ['con sesión de encargada', { id: 2, nombre: 'Encargada', rol: 'encargada' as const }],
    ['con sesión de distribuidor', { id: 3, nombre: 'Distribuidor', rol: 'distribuidor' as const }],
  ])('%s no muestra "Mis pedidos"', async function (_caso, usuario) {
    renderizarComo(usuario, '/catalogo/carrito');

    await screen.findByRole('link', { name: 'Carrito vacío' });
    expect(screen.queryByRole('link', { name: 'Mis pedidos' })).not.toBeInTheDocument();
  });
});
