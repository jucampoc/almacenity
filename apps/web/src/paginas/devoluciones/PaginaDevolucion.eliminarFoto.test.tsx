import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { DetalleDevolucion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  clavesVentas,
  eliminarFotoDevolucion,
  listarDevoluciones,
  obtenerDevolucion,
} from '../../api/ventas';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { rutas } from '../../rutas/enrutador';
import { ContextoSesion } from '../../sesion/contexto';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarDevoluciones: vi.fn(),
    obtenerDevolucion: vi.fn(),
    eliminarFotoDevolucion: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerDevolucion);
const eliminarSimulado = vi.mocked(eliminarFotoDevolucion);
const listarSimulado = vi.mocked(listarDevoluciones);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const FOTO_UNO = { id: 5, url: '/api/archivos/devoluciones/31/a.webp' };
const FOTO_DOS = { id: 6, url: '/api/archivos/devoluciones/31/b.webp' };

const PENDIENTE: DetalleDevolucion = {
  id: 31,
  fecha: '2026-11-03T15:00:00.000Z',
  estado: 'pendiente',
  cantidad: 1,
  motivo: 'Llegó con la tapa rota',
  montoCredito: 0,
  fotos: [FOTO_UNO, FOTO_DOS],
  pedido: { numero: 15, estado: 'entregado' },
  cliente: { id: 4, nombre: 'Tienda La Esquina' },
  linea: {
    varianteId: 10,
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    variante: 'Azul',
    codigoVariante: 'T-AZ',
    cantidadPedida: 3,
    precioUnitario: 22000,
  },
  resolucion: null,
};
const SIN_PRIMERA: DetalleDevolucion = { ...PENDIENTE, fotos: [FOTO_DOS] };

function renderizar(ruta = '/devoluciones/31') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario: ENCARGADA })}>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return clienteConsultas;
}

async function abrirDetalle() {
  return screen.findByRole('heading', { level: 1, name: 'Devolución #31' });
}

function galeria() {
  return screen.getByRole('list', { name: 'Fotos de la devolución' });
}

function imagenes() {
  return within(galeria())
    .getAllByRole('img')
    .map(function (imagen) {
      return imagen.getAttribute('src');
    });
}

function dialogo() {
  return screen.getByRole('alertdialog', { name: '¿Eliminar la foto 1 de la devolución #31?' });
}

async function pedirEliminarPrimera(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Eliminar foto 1 de la devolución #31' }));
  return dialogo();
}

describe('PaginaDevolucion: eliminar fotos', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    eliminarSimulado.mockReset();
    listarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(PENDIENTE);
    eliminarSimulado.mockResolvedValue(SIN_PRIMERA);
    listarSimulado.mockResolvedValue({
      devoluciones: [{ ...PENDIENTE, fotos: 2 }],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
  });

  it('cancelar cierra la confirmación sin eliminar la foto', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await abrirDetalle();

    const confirmacion = await pedirEliminarPrimera(usuario);
    expect(confirmacion).toHaveTextContent('¿Eliminar esta foto?');
    expect(eliminarSimulado).not.toHaveBeenCalled();

    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(eliminarSimulado).not.toHaveBeenCalled();
    expect(imagenes()).toEqual([FOTO_UNO.url, FOTO_DOS.url]);
  });

  it('al confirmar elimina una sola vez, actualiza el detalle y marca el listado para refrescar el conteo', async function () {
    const usuario = userEvent.setup();
    let responder: (detalle: DetalleDevolucion) => void = function () {};
    eliminarSimulado.mockReturnValue(
      new Promise(function (resolver) {
        responder = resolver;
      }),
    );
    const clienteConsultas = renderizar('/devoluciones?estado=pendiente');
    await usuario.click(await screen.findByRole('link', { name: 'Ver devolución #31' }));
    await abrirDetalle();
    const lista = clavesVentas.listaDevoluciones({ estado: 'pendiente' });
    const confirmacion = await pedirEliminarPrimera(usuario);

    await usuario.dblClick(within(confirmacion).getByRole('button', { name: 'Confirmar' }));
    const enviando = within(confirmacion).getByRole('button', { name: 'Eliminando…' });
    expect(enviando).toBeDisabled();
    expect(within(confirmacion).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(eliminarSimulado).toHaveBeenCalledTimes(1);
    expect(eliminarSimulado).toHaveBeenCalledWith(31, FOTO_UNO.id);

    responder(SIN_PRIMERA);

    expect(await screen.findByText('Foto eliminada de la devolución')).toBeInTheDocument();
    expect(imagenes()).toEqual([FOTO_DOS.url]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(clienteConsultas.getQueryData(clavesVentas.devolucion(31))).toEqual(SIN_PRIMERA);
    expect(obtenerSimulado).toHaveBeenCalledTimes(1);
    expect(clienteConsultas.getQueryState(lista)?.isInvalidated).toBe(true);
    expect(eliminarSimulado).toHaveBeenCalledTimes(1);
  });

  it.each([
    [409, 'Solo se pueden eliminar fotos de devoluciones pendientes; esta ya fue aprobada'],
    [500, 'Error del servidor'],
  ])(
    'ante un %s conserva la foto, muestra el error y permite reintentar',
    async function (estado, mensaje) {
      const usuario = userEvent.setup();
      eliminarSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
      renderizar();
      await abrirDetalle();
      const confirmacion = await pedirEliminarPrimera(usuario);

      await usuario.click(within(confirmacion).getByRole('button', { name: 'Confirmar' }));

      expect(await within(confirmacion).findByRole('alert')).toHaveTextContent(mensaje);
      expect(imagenes()).toEqual([FOTO_UNO.url, FOTO_DOS.url]);
      expect(screen.queryByText('Foto eliminada de la devolución')).not.toBeInTheDocument();
      const reintentar = within(confirmacion).getByRole('button', { name: 'Confirmar' });
      expect(reintentar).toBeEnabled();

      await usuario.click(reintentar);

      expect(await screen.findByText('Foto eliminada de la devolución')).toBeInTheDocument();
      expect(imagenes()).toEqual([FOTO_DOS.url]);
      expect(eliminarSimulado).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['aprobada', 'rechazada'] as const)(
    'una devolución %s muestra las fotos sin la acción de eliminar',
    async function (estado) {
      obtenerSimulado.mockResolvedValue({
        ...PENDIENTE,
        estado,
        resolucion: { fecha: '2026-11-04T15:00:00.000Z', usuario: { id: 2, nombre: 'Encargada' } },
      });
      renderizar();
      await abrirDetalle();

      expect(imagenes()).toEqual([FOTO_UNO.url, FOTO_DOS.url]);
      expect(screen.queryByRole('button', { name: /^Eliminar foto/ })).not.toBeInTheDocument();
    },
  );
});
