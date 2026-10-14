import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DetallePedidoEmpleado, UsuarioSesion } from '@almacenity/tipos';
import { listarCatalogo, listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import { cancelarPedido, editarPedido, obtenerPedido } from '../../api/ventas';
import { crearPagina, renderizarComo } from '../../pruebas/catalogo';
import { crearDetalle } from '../../pruebas/pedidos';
import { formatearFechaHora } from '../../utilidades/fechas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerPedido: vi.fn(),
    editarPedido: vi.fn(),
    cancelarPedido: vi.fn(),
  };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn(), listarCatalogo: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerPedido);
const editarSimulado = vi.mocked(editarPedido);
const cancelarSimulado = vi.mocked(cancelarPedido);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([]));

const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada de prueba', rol: 'encargada' };
const VERSION = '2026-10-13T15:00:00.000Z';

function crearPedidoEmpleado(cambios: Partial<DetallePedidoEmpleado> = {}): DetallePedidoEmpleado {
  const detalle = crearDetalle();
  return {
    id: detalle.id,
    numero: 12,
    estado: 'pendiente',
    fecha: detalle.fecha,
    nota: detalle.nota,
    total: detalle.total,
    lineas: detalle.lineas,
    version: VERSION,
    cliente: {
      id: 2,
      nombre: 'Tienda La Esquina',
      telefono: '3000000101',
      direccion: 'Calle 10 # 5-20',
      tieneCuenta: false,
    },
    creadoPor: { id: 4, nombre: 'Distribuidor de prueba' },
    factura: null,
    fechaEntrega: null,
    cancelacion: null,
    ...cambios,
  };
}

async function abrir(usuario: UsuarioSesion = DISTRIBUIDOR) {
  renderizarComo(usuario, '/pedidos/12');
  return screen.findByRole('heading', { name: 'Pedido #12' });
}

describe('PaginaPedido', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    editarSimulado.mockReset();
    cancelarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    vi.mocked(listarVariantesCarrito).mockResolvedValue([]);
  });

  it('muestra número, estado con los nombres internos, cliente, creador, líneas, nota y total', async function () {
    await abrir();

    expect(obtenerSimulado).toHaveBeenCalledWith(12);
    expect(document.title).toBe('Pedido #12 · Almacenity');
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    const cliente = screen.getByRole('region', { name: 'Cliente' });
    expect(cliente).toHaveTextContent('Tienda La Esquina');
    expect(cliente).toHaveTextContent('3000000101');
    expect(cliente).toHaveTextContent('Calle 10 # 5-20');
    expect(screen.getByText('Creado por Distribuidor de prueba')).toBeInTheDocument();
    const productos = screen.getByRole('region', { name: 'Productos del pedido' });
    expect(
      within(productos).getByRole('listitem', { name: 'Toalla de baño (Azul)' }),
    ).toBeInTheDocument();
    expect(productos).toHaveTextContent('Entregar en la tarde');
    expect(screen.getByRole('button', { name: 'Editar pedido' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a pedidos' })).toHaveAttribute(
      'href',
      '/pedidos',
    );
  });

  it('un pedido cancelado muestra motivo, fecha y quién lo canceló, sin botones', async function () {
    obtenerSimulado.mockResolvedValue(
      crearPedidoEmpleado({
        estado: 'cancelado',
        cancelacion: {
          motivo: 'Cliente desistió',
          fecha: '2026-10-13T18:30:00.000Z',
          canceladoPor: { id: 2, nombre: 'Encargada de prueba' },
        },
      }),
    );
    await abrir();

    const cancelacion = screen.getByRole('region', { name: 'Cancelación' });
    expect(cancelacion).toHaveTextContent(
      `Por Encargada de prueba el ${formatearFechaHora('2026-10-13T18:30:00.000Z')}`,
    );
    expect(cancelacion).toHaveTextContent('Motivo: Cliente desistió');
    expect(screen.getByText('Cancelado')).toBeInTheDocument();
    expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  });

  it('el motivo de cancelación es obligatorio y el error aparece junto al campo', async function () {
    const usuario = userEvent.setup();
    cancelarSimulado.mockResolvedValue(
      crearPedidoEmpleado({
        estado: 'cancelado',
        version: '2026-10-13T19:00:00.000Z',
        cancelacion: {
          motivo: 'Sin respuesta del cliente',
          fecha: '2026-10-13T19:00:00.000Z',
          canceladoPor: { id: 2, nombre: 'Encargada de prueba' },
        },
      }),
    );
    await abrir(ENCARGADA);

    await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
    const dialogo = screen.getByRole('alertdialog');
    expect(within(dialogo).getByText('Obligatorio · 0/300')).toBeInTheDocument();
    await usuario.type(within(dialogo).getByLabelText('¿Por qué lo cancelas?'), ' no ');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar cancelación' }));

    const campo = within(dialogo).getByLabelText('¿Por qué lo cancelas?');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription(/El motivo debe tener entre 3 y 300 caracteres/);
    expect(cancelarSimulado).not.toHaveBeenCalled();

    await usuario.clear(campo);
    await usuario.type(campo, 'Sin respuesta del cliente');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar cancelación' }));

    expect(cancelarSimulado).toHaveBeenCalledWith(12, {
      motivo: 'Sin respuesta del cliente',
      versionEsperada: VERSION,
    });
    expect(await screen.findByText('Pedido cancelado')).toBeInTheDocument();
  });

  it('edita con la ruta de empleados y la versión del pedido', async function () {
    const usuario = userEvent.setup();
    editarSimulado.mockResolvedValue(crearPedidoEmpleado({ version: '2026-10-13T16:00:00.000Z' }));
    await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Editar pedido' }));
    const formulario = await screen.findByRole('form', { name: 'Editar pedido' });
    await usuario.click(
      within(formulario).getByRole('button', { name: 'Quitar Toalla de baño (Azul)' }),
    );
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(editarSimulado).toHaveBeenCalledWith(12, {
      lineas: [{ varianteId: 1, cantidad: 3, precioEsperado: 9900 }],
      nota: 'Entregar en la tarde',
      versionEsperada: VERSION,
    });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
  });

  it.each([
    [403, 'Este pedido lo creó otro distribuidor.'],
    [404, 'No encontramos este pedido'],
  ])('un %i muestra "%s"', async function (estado, mensaje) {
    obtenerSimulado.mockRejectedValue(new ErrorApi(estado, ['x']));
    renderizarComo(DISTRIBUIDOR, '/pedidos/12');

    expect(await screen.findByRole('heading', { name: mensaje })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a pedidos' })).toHaveAttribute('href', '/pedidos');
  });
});

describe('PaginaPedidos: ir al pedido', function () {
  it('lleva al pedido escrito, aceptando "#"', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    const enrutador = renderizarComo(DISTRIBUIDOR, '/pedidos');

    await usuario.type(await screen.findByLabelText('Ir al pedido #'), '#12');
    await usuario.click(screen.getByRole('button', { name: 'Ir' }));

    expect(enrutador.state.location.pathname).toBe('/pedidos/12');
    expect(await screen.findByRole('heading', { name: 'Pedido #12' })).toBeInTheDocument();
  });

  it.each(['abc', '0', '1.5', ''])('"%s" no es un número válido', async function (texto) {
    const usuario = userEvent.setup();
    const enrutador = renderizarComo(DISTRIBUIDOR, '/pedidos');
    const campo = await screen.findByLabelText('Ir al pedido #');

    if (texto) {
      await usuario.type(campo, texto);
    }
    await usuario.click(screen.getByRole('button', { name: 'Ir' }));

    expect(screen.getByText('Escribe un número de pedido válido')).toBeInTheDocument();
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(enrutador.state.location.pathname).toBe('/pedidos');
  });
});
