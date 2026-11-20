import type { DetalleCuadre, PerfilUsuario, ResumenCuadre } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerCuadre,
  obtenerEfectivoPendiente,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarCuadres: vi.fn(),
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerCuadre: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const cuadresSimulado = vi.mocked(listarCuadres);
const detalleSimulado = vi.mocked(obtenerCuadre);
const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);
const SOLO_CUADRES: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};

const RESUMEN: ResumenCuadre = {
  id: 12,
  fecha: '2026-11-18T19:00:00.000Z',
  repartidor: { id: 4, nombre: 'Carlos Repartidor' },
  recibidoPor: { id: 2, nombre: 'Laura Encargada' },
  montoEsperado: 999.99,
  montoEntregado: 1000.5,
  diferencia: 0.51,
  cantidadPagos: 2,
};

const DETALLE: DetalleCuadre = {
  ...RESUMEN,
  pagos: [
    {
      id: 70,
      monto: 600.25,
      fecha: '2026-11-17T10:00:00.000Z',
      factura: { numero: 31 },
      pedido: { numero: 57 },
      cliente: { id: 9, nombre: 'Tienda La Esquina' },
      recibidoPor: { id: 4, nombre: 'Carlos Repartidor' },
      excepcion: null,
    },
    {
      id: 71,
      monto: 399.75,
      fecha: '2026-11-18T09:30:00.000Z',
      factura: { numero: 32 },
      pedido: { numero: 58 },
      cliente: { id: 10, nombre: 'Miscelánea Don Pepe' },
      recibidoPor: { id: 6, nombre: 'Diana Mensajera' },
      excepcion: null,
    },
  ],
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function tarjeta() {
  return screen.getByRole('listitem', { name: 'Cuadre #12' });
}

function panel() {
  return within(tarjeta()).getByRole('region', { name: 'Detalle del cuadre #12' });
}

async function abrir() {
  const usuario = userEvent.setup();
  renderizarComo(SOLO_CUADRES, '/cobros/cuadres');
  await screen.findByRole('listitem', { name: 'Cuadre #12' });
  return usuario;
}

async function verDetalle(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(
    within(tarjeta()).getByRole('button', { name: 'Ver detalle del cuadre #12' }),
  );
}

describe('PaginaCobros: detalle de un cuadre', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    cuadresSimulado.mockReset();
    detalleSimulado.mockReset();
    efectivoSimulado.mockReset();
    vi.mocked(listarFacturasPorCobrar).mockReset();
    vi.mocked(listarTransferenciasPendientes).mockReset();
    cuadresSimulado.mockResolvedValue({
      cuadres: [RESUMEN],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
    efectivoSimulado.mockResolvedValue({ repartidores: [] });
    detalleSimulado.mockResolvedValue(DETALLE);
  });

  describe('abrir el detalle', function () {
    it('no consulta el detalle hasta abrirlo', async function () {
      await abrir();

      const boton = within(tarjeta()).getByRole('button', {
        name: 'Ver detalle del cuadre #12',
      });
      expect(boton).toHaveAttribute('aria-expanded', 'false');
      expect(boton.className).toContain('min-h-12');
      expect(detalleSimulado).not.toHaveBeenCalled();
      expect(
        within(tarjeta()).queryByRole('region', { name: 'Detalle del cuadre #12' }),
      ).not.toBeInTheDocument();
    });

    it('al abrirlo consulta el cuadre por su id y lo puede ocultar', async function () {
      const usuario = await abrir();

      await verDetalle(usuario);

      expect(await within(panel()).findByRole('list')).toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(1);
      expect(detalleSimulado).toHaveBeenCalledWith(12);
      const ocultar = within(tarjeta()).getByRole('button', {
        name: 'Ocultar detalle del cuadre #12',
      });
      expect(ocultar).toHaveAttribute('aria-expanded', 'true');
      expect(ocultar).toHaveAttribute('aria-controls', panel().id);

      await usuario.click(ocultar);

      expect(
        within(tarjeta()).queryByRole('region', { name: 'Detalle del cuadre #12' }),
      ).not.toBeInTheDocument();
    });

    it('consultar el detalle no vuelve a consultar el historial ni otras secciones', async function () {
      const usuario = await abrir();

      await verDetalle(usuario);
      await within(panel()).findByRole('list');

      expect(cuadresSimulado).toHaveBeenCalledTimes(1);
      expect(efectivoSimulado).not.toHaveBeenCalled();
    });
  });

  describe('pagos', function () {
    it('muestra factura, pedido, cliente, quién recibió, monto y fecha de cada pago', async function () {
      const usuario = await abrir();

      await verDetalle(usuario);

      const pagos = within(
        await within(panel()).findByRole('list', { name: 'Pagos del cuadre #12' }),
      ).getAllByRole('listitem');
      expect(
        pagos.map(function (pago) {
          return pago.getAttribute('aria-label');
        }),
      ).toEqual(['Pago de la factura #31', 'Pago de la factura #32']);
      expect(normalizar(pagos[0].textContent)).toBe(
        normalizar(
          `Factura #31 · Pedido #57${formatearPesos(600.25)}Tienda La Esquina` +
            `Recibido por Carlos Repartidor · ${formatearFechaHora('2026-11-17T10:00:00.000Z')}`,
        ),
      );
      expect(normalizar(pagos[1].textContent)).toContain('Recibido por Diana Mensajera');
      expect(normalizar(pagos[1].textContent)).toContain('Miscelánea Don Pepe');
      expect(panel().textContent).not.toMatch(/teléfono|dirección|costo|saldo/i);
    });

    it('conserva el resumen guardado sin recalcularlo con los pagos', async function () {
      const usuario = await abrir();
      const antes = normalizar(tarjeta().querySelector('dl')?.textContent ?? null);

      await verDetalle(usuario);
      await within(panel()).findByRole('list');

      expect(normalizar(tarjeta().querySelector('dl')?.textContent ?? null)).toBe(antes);
      expect(antes).toContain(`Monto esperado${normalizar(formatearPesos(999.99))}`);
      expect(normalizar(panel().textContent)).not.toContain(normalizar(formatearPesos(1000)));
    });

    it('un cuadre sin pagos lo indica', async function () {
      detalleSimulado.mockResolvedValue({ ...DETALLE, cantidadPagos: 0, pagos: [] });
      const usuario = await abrir();

      await verDetalle(usuario);

      expect(
        await within(panel()).findByText('Este cuadre no tiene pagos ligados.'),
      ).toBeInTheDocument();
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      detalleSimulado.mockReturnValue(new Promise(function () {}));
      const usuario = await abrir();

      await verDetalle(usuario);

      expect(within(panel()).getByRole('status')).toHaveTextContent('Cargando detalle del cuadre…');
    });

    it('si falla muestra el error y Reintentar vuelve a consultar solo el detalle', async function () {
      detalleSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el detalle']))
        .mockResolvedValueOnce(DETALLE);
      const usuario = await abrir();

      await verDetalle(usuario);

      const alerta = await within(panel()).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el detalle');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(
        await within(panel()).findByRole('list', { name: 'Pagos del cuadre #12' }),
      ).toBeInTheDocument();
      expect(within(panel()).queryByRole('alert')).not.toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(2);
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);
    });

    it('un 404 indica que el cuadre ya no existe, sin ofrecer reintentar', async function () {
      detalleSimulado.mockRejectedValue(new ErrorApi(404, ['El cuadre no existe']));
      const usuario = await abrir();

      await verDetalle(usuario);

      expect(await within(panel()).findByRole('alert')).toHaveTextContent(
        'Este cuadre ya no existe.',
      );
      expect(within(panel()).queryByRole('button')).not.toBeInTheDocument();
      expect(within(panel()).queryByRole('list')).not.toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(1);
    });

    it('un error en el detalle no afecta al historial', async function () {
      detalleSimulado.mockRejectedValue(new ErrorApi(500, ['Falló el detalle']));
      const usuario = await abrir();

      await verDetalle(usuario);
      await within(panel()).findByRole('alert');

      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(
        screen.queryByRole('region', { name: 'Efectivo pendiente de cuadre' }),
      ).not.toBeInTheDocument();
      expect(tarjeta()).toBeInTheDocument();
    });
  });
});
