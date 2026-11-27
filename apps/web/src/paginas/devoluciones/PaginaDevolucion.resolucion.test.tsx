import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { DetalleDevolucion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  clavesVentas,
  listarDevoluciones,
  obtenerDevolucion,
  resolverDevolucion,
} from '../../api/ventas';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { rutas } from '../../rutas/enrutador';
import { ContextoSesion } from '../../sesion/contexto';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarDevoluciones: vi.fn(),
    obtenerDevolucion: vi.fn(),
    resolverDevolucion: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerDevolucion);
const resolverSimulado = vi.mocked(resolverDevolucion);
const listarSimulado = vi.mocked(listarDevoluciones);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};

const PENDIENTE: DetalleDevolucion = {
  id: 31,
  fecha: '2026-11-03T15:00:00.000Z',
  estado: 'pendiente',
  cantidad: 2,
  motivo: 'Llegó con la tapa rota',
  montoCredito: 0,
  fotos: [],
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

const RESOLUCION = {
  fecha: '2026-11-15T15:00:00.000Z',
  usuario: { id: 2, nombre: 'Encargada de prueba' },
};
const APROBADA: DetalleDevolucion = {
  ...PENDIENTE,
  estado: 'aprobada',
  montoCredito: 44000,
  resolucion: RESOLUCION,
};
const RECHAZADA: DetalleDevolucion = { ...PENDIENTE, estado: 'rechazada', resolucion: RESOLUCION };

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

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
  return { clienteConsultas, enrutador };
}

async function abrirDetalle() {
  return screen.findByRole('heading', { level: 1, name: 'Devolución #31' });
}

function dialogo() {
  return screen.getByRole('alertdialog');
}

function etiquetaEstado() {
  return (screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement).textContent;
}

describe('PaginaDevolucion: resolución', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    resolverSimulado.mockReset();
    listarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(PENDIENTE);
    listarSimulado.mockResolvedValue({
      devoluciones: [{ ...PENDIENTE, fotos: 0 }],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
  });

  describe('acciones disponibles', function () {
    it('una pendiente ofrece aprobar y rechazar por separado', async function () {
      renderizar();
      await abrirDetalle();

      const acciones = screen.getByRole('region', { name: 'Resolver devolución' });
      expect(
        within(acciones)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.textContent;
          }),
      ).toEqual(['Aprobar', 'Rechazar']);
    });

    it.each([
      ['aprobada', APROBADA],
      ['rechazada', RECHAZADA],
    ])('una %s no muestra acciones', async function (_estado, detalle) {
      obtenerSimulado.mockResolvedValue(detalle);
      renderizar();
      await abrirDetalle();

      expect(screen.queryByRole('region', { name: 'Resolver devolución' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^(Aprobar|Rechazar)$/ }),
      ).not.toBeInTheDocument();
    });
  });

  describe('confirmación', function () {
    it('aprobar pide confirmación con el crédito y "Volver" no envía nada', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await abrirDetalle();

      await usuario.click(screen.getByRole('button', { name: 'Aprobar' }));

      expect(dialogo()).toHaveAccessibleName('¿Aprobar la devolución?');
      expect(normalizar(dialogo().textContent)).toContain(
        `Se descontará un crédito de ${normalizar(formatearPesos(44000))} del saldo de la factura del pedido #15`,
      );
      expect(resolverSimulado).not.toHaveBeenCalled();

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(resolverSimulado).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Aprobar' })).toBeInTheDocument();
    });

    it.each([
      ['Aprobar', 'Confirmar aprobación', 'aprobada'],
      ['Rechazar', 'Confirmar rechazo', 'rechazada'],
    ] as const)(
      '"%s" solo envía al confirmar con "%s"',
      async function (accion, confirmar, estado) {
        const usuario = userEvent.setup();
        resolverSimulado.mockResolvedValue(estado === 'aprobada' ? APROBADA : RECHAZADA);
        renderizar();
        await abrirDetalle();

        await usuario.click(screen.getByRole('button', { name: accion }));
        expect(resolverSimulado).not.toHaveBeenCalled();
        await usuario.click(within(dialogo()).getByRole('button', { name: confirmar }));

        await waitFor(function () {
          expect(resolverSimulado).toHaveBeenCalledTimes(1);
        });
        expect(resolverSimulado).toHaveBeenCalledWith(31, { estado });
      },
    );

    it('rechazar advierte que no habrá crédito', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await abrirDetalle();

      await usuario.click(screen.getByRole('button', { name: 'Rechazar' }));

      expect(dialogo()).toHaveAccessibleName('¿Rechazar la devolución?');
      expect(dialogo()).toHaveTextContent('quedará rechazada sin crédito');
    });
  });

  describe('envíos duplicados', function () {
    it('mientras se envía bloquea confirmar y volver, y no repite la petición', async function () {
      const usuario = userEvent.setup();
      let responder: (detalle: DetalleDevolucion) => void = function () {};
      resolverSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      renderizar();
      await abrirDetalle();
      await usuario.click(screen.getByRole('button', { name: 'Aprobar' }));
      const confirmar = within(dialogo()).getByRole('button', { name: 'Confirmar aprobación' });

      await usuario.dblClick(confirmar);
      await usuario.click(confirmar);

      expect(confirmar).toBeDisabled();
      expect(confirmar).toHaveTextContent('Aprobando…');
      expect(within(dialogo()).getByRole('button', { name: 'Volver' })).toBeDisabled();
      expect(resolverSimulado).toHaveBeenCalledTimes(1);

      responder(APROBADA);

      expect(await screen.findByText('Devolución aprobada')).toBeInTheDocument();
      expect(resolverSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('éxito', function () {
    it('al aprobar actualiza el detalle, quita las acciones y marca el listado para refrescarse', async function () {
      const usuario = userEvent.setup();
      resolverSimulado.mockResolvedValue(APROBADA);
      const { clienteConsultas, enrutador } = renderizar('/devoluciones?estado=pendiente');
      await usuario.click(await screen.findByRole('link', { name: 'Ver devolución #31' }));
      await abrirDetalle();
      const lista = clavesVentas.listaDevoluciones({ estado: 'pendiente' });
      expect(clienteConsultas.getQueryState(lista)?.isInvalidated).toBe(false);

      await usuario.click(screen.getByRole('button', { name: 'Aprobar' }));
      await usuario.click(within(dialogo()).getByRole('button', { name: 'Confirmar aprobación' }));

      expect(await screen.findByText('Devolución aprobada')).toBeInTheDocument();
      expect(etiquetaEstado()).toContain('Aprobada');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Resolver devolución' })).not.toBeInTheDocument();
      expect(screen.getByText(/^Aprobada por Encargada de prueba el /)).toBeInTheDocument();
      expect(
        normalizar(screen.getByRole('region', { name: 'Datos de la devolución' }).textContent),
      ).toContain(`Crédito${normalizar(formatearPesos(44000))}`);
      expect(clienteConsultas.getQueryData(clavesVentas.devolucion(31))).toEqual(APROBADA);
      expect(obtenerSimulado).toHaveBeenCalledTimes(1);
      expect(clienteConsultas.getQueryState(lista)?.isInvalidated).toBe(true);

      await usuario.click(screen.getByRole('link', { name: 'Volver a devoluciones' }));

      expect(enrutador.state.location.search).toBe('?estado=pendiente');
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
    });

    it('al rechazar muestra el estado rechazado sin acciones', async function () {
      const usuario = userEvent.setup();
      resolverSimulado.mockResolvedValue(RECHAZADA);
      renderizar();
      await abrirDetalle();

      await usuario.click(screen.getByRole('button', { name: 'Rechazar' }));
      await usuario.click(within(dialogo()).getByRole('button', { name: 'Confirmar rechazo' }));

      expect(await screen.findByText('Devolución rechazada')).toBeInTheDocument();
      expect(etiquetaEstado()).toContain('Rechazada');
      expect(screen.queryByRole('region', { name: 'Resolver devolución' })).not.toBeInTheDocument();
    });
  });

  describe('errores', function () {
    it.each([
      [409, 'El crédito de $ 44.000 supera el saldo de la factura ($ 10.000)'],
      [500, 'Error del servidor'],
    ])(
      'ante un %s conserva la devolución pendiente, muestra el error y permite reintentar',
      async function (estadoHttp, mensaje) {
        const usuario = userEvent.setup();
        resolverSimulado
          .mockRejectedValueOnce(new ErrorApi(estadoHttp, [mensaje]))
          .mockResolvedValueOnce(APROBADA);
        renderizar();
        await abrirDetalle();
        await usuario.click(screen.getByRole('button', { name: 'Aprobar' }));

        await usuario.click(
          within(dialogo()).getByRole('button', { name: 'Confirmar aprobación' }),
        );

        expect(await within(dialogo()).findByRole('alert')).toHaveTextContent(mensaje);
        expect(etiquetaEstado()).toContain('Pendiente');
        expect(screen.queryByText('Devolución aprobada')).not.toBeInTheDocument();
        const confirmar = within(dialogo()).getByRole('button', { name: 'Confirmar aprobación' });
        expect(confirmar).toBeEnabled();

        await usuario.click(confirmar);

        expect(await screen.findByText('Devolución aprobada')).toBeInTheDocument();
        expect(resolverSimulado).toHaveBeenCalledTimes(2);
      },
    );

    it('tras un error, "Volver" cierra la confirmación y limpia el mensaje', async function () {
      const usuario = userEvent.setup();
      resolverSimulado.mockRejectedValue(new ErrorApi(409, ['La devolución ya fue rechazada']));
      renderizar();
      await abrirDetalle();
      await usuario.click(screen.getByRole('button', { name: 'Aprobar' }));
      await usuario.click(within(dialogo()).getByRole('button', { name: 'Confirmar aprobación' }));
      await within(dialogo()).findByRole('alert');

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Volver' }));
      await usuario.click(screen.getByRole('button', { name: 'Rechazar' }));

      expect(within(dialogo()).queryByRole('alert')).not.toBeInTheDocument();
      expect(etiquetaEstado()).toContain('Pendiente');
    });
  });
});
