import type {
  DetalleExcepcionPago,
  ExcepcionPago,
  PaginaExcepcionesPago,
  UsuarioSesion,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarCuadres,
  listarEfectivoEnRevision,
  listarExcepcionesPago,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerEfectivoPendiente,
  obtenerExcepcionPago,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarExcepcionesPago: vi.fn(),
    obtenerExcepcionPago: vi.fn(),
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
    listarCuadres: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarExcepcionesPago);
const detalleSimulado = vi.mocked(obtenerExcepcionPago);
const OTRAS_BANDEJAS = [
  vi.mocked(listarFacturasPorCobrar),
  vi.mocked(listarTransferenciasPendientes),
  vi.mocked(listarTransferenciasEnRevision),
  vi.mocked(obtenerEfectivoPendiente),
  vi.mocked(listarEfectivoEnRevision),
  vi.mocked(listarCuadres),
];

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Laura', rol: 'encargada' };
const LAURA = { id: 2, nombre: 'Laura Gómez' };
const MARIO = { id: 1, nombre: 'Mario Ruiz' };
const CARLOS = { id: 4, nombre: 'Carlos Pérez' };

function resumen(id: number, factura: number): ExcepcionPago {
  return {
    id,
    version: 3,
    estado: 'cerrada',
    custodia: 'persona',
    custodio: MARIO,
    resultado: 'devuelta',
    abiertaEn: '2026-11-18T15:00:00.000Z',
    abiertaPor: MARIO,
    cargaInicial: false,
    cerradaEn: '2026-11-19T16:00:00.000Z',
    cerradaPor: LAURA,
    pago: {
      id: id * 10,
      monto: 15000.5,
      medio: 'efectivo',
      fecha: '2026-11-17T10:00:00.000Z',
      recibidoPor: CARLOS,
      estado: 'pendiente',
    },
    factura: { numero: factura },
    pedido: { numero: factura + 100 },
    cliente: { nombre: 'Tienda La Esquina' },
    accionesDisponibles: [],
  };
}

const PRIMERA = resumen(7, 31);
const SEGUNDA = resumen(8, 32);

const DETALLE: DetalleExcepcionPago = {
  ...PRIMERA,
  eventos: [
    {
      id: 1,
      tipo: 'abierta',
      registradoPor: MARIO,
      entregadoPor: null,
      recibidoPor: null,
      custodiaResultante: 'persona',
      custodioResultante: CARLOS,
      nota: null,
      referencia: null,
      fechaHecho: '2026-11-18T15:00:00.000Z',
      registradoEn: '2026-11-18T15:00:00.000Z',
    },
    {
      id: 2,
      tipo: 'entregado_a_bodega',
      registradoPor: LAURA,
      entregadoPor: CARLOS,
      recibidoPor: MARIO,
      custodiaResultante: 'persona',
      custodioResultante: MARIO,
      nota: 'Entregó el efectivo en la bodega',
      referencia: null,
      fechaHecho: '2026-11-19T09:00:00.000Z',
      registradoEn: '2026-11-19T09:05:00.000Z',
    },
    {
      id: 3,
      tipo: 'devuelta',
      registradoPor: LAURA,
      entregadoPor: MARIO,
      recibidoPor: null,
      custodiaResultante: null,
      custodioResultante: null,
      nota: 'Se devolvió al cliente en la tienda',
      referencia: 'REC-55',
      fechaHecho: '2026-11-19T15:30:00.000Z',
      registradoEn: '2026-11-19T16:00:00.000Z',
    },
  ],
  reembolso: {
    id: 40,
    monto: 15000.5,
    medioSalida: 'transferencia',
    entregadoPor: MARIO,
    registradoPor: LAURA,
    fechaDevolucion: '2026-11-19T15:30:00.000Z',
    referencia: 'REC-55',
    registradoEn: '2026-11-19T16:00:00.000Z',
  },
};

function pagina(excepciones: ExcepcionPago[]): PaginaExcepcionesPago {
  return { excepciones, total: excepciones.length, pagina: 1, porPagina: 10, totalPaginas: 1 };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ');
}

function tarjeta(factura: number) {
  return screen.findByRole('listitem', { name: `Excepción del pago de la factura #${factura}` });
}

function control(id: number, accion: 'Ver' | 'Ocultar' = 'Ver') {
  return screen.getByRole('button', { name: `${accion} detalle de la excepción #${id}` });
}

function panel(id: number) {
  return screen.getByRole('region', { name: `Detalle de la excepción #${id}` });
}

async function abrir(id = 7) {
  const usuario = userEvent.setup();
  renderizarComo(ENCARGADA, '/cobros/excepciones');
  await tarjeta(31);
  await usuario.click(control(id));
  return usuario;
}

describe('PaginaCobros: detalle de una excepción de pago', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(pagina([PRIMERA, SEGUNDA]));
    detalleSimulado.mockReset();
    detalleSimulado.mockResolvedValue(DETALLE);
    for (const simulado of OTRAS_BANDEJAS) {
      simulado.mockReset();
    }
  });

  describe('apertura bajo demanda', function () {
    it('con el detalle cerrado no consulta ni reserva espacio en la tarjeta', async function () {
      renderizarComo(ENCARGADA, '/cobros/excepciones');
      const primera = await tarjeta(31);

      expect(detalleSimulado).not.toHaveBeenCalled();
      expect(within(primera).queryByRole('region')).not.toBeInTheDocument();
      expect(control(7)).toHaveAttribute('aria-expanded', 'false');
      expect(control(7)).not.toHaveAttribute('aria-controls');
      expect(control(7)).toHaveTextContent('Ver detalle');
    });

    it('al abrir consulta solo ese detalle, enlaza el panel y vuelve a ocultarlo', async function () {
      const usuario = await abrir();

      expect(await within(panel(7)).findByRole('list')).toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(1);
      expect(detalleSimulado).toHaveBeenCalledWith(7);
      const boton = control(7, 'Ocultar');
      expect(boton).toHaveAttribute('aria-expanded', 'true');
      expect(boton).toHaveAttribute('aria-controls', panel(7).id);
      expect(boton).toHaveTextContent('Ocultar detalle');
      expect(control(8)).toHaveAttribute('aria-expanded', 'false');

      await usuario.click(boton);

      expect(
        screen.queryByRole('region', { name: 'Detalle de la excepción #7' }),
      ).not.toBeInTheDocument();
      expect(control(7)).toHaveAttribute('aria-expanded', 'false');
    });

    it('volver a abrirlo muestra al instante lo ya cargado de su propia clave y lo actualiza', async function () {
      const usuario = await abrir();
      await within(panel(7)).findByRole('list');
      await usuario.click(control(7, 'Ocultar'));
      detalleSimulado.mockReturnValue(new Promise(function () {}));

      await usuario.click(control(7));

      expect(
        within(panel(7)).getByRole('list', { name: 'Historial de la excepción #7' }),
      ).toBeInTheDocument();
      expect(within(panel(7)).queryByRole('status')).not.toBeInTheDocument();
      expect(detalleSimulado.mock.calls).toEqual([[7], [7]]);
      expect(listarSimulado).toHaveBeenCalledTimes(1);
    });

    it('abrir detalles no vuelve a consultar la lista ni otras bandejas de /cobros', async function () {
      const usuario = await abrir();
      await within(panel(7)).findByRole('list');
      await usuario.click(control(8));
      await within(panel(8)).findByRole('list');

      expect(listarSimulado).toHaveBeenCalledTimes(1);
      expect(detalleSimulado.mock.calls).toEqual([[7], [8]]);
      for (const simulado of OTRAS_BANDEJAS) {
        expect(simulado).not.toHaveBeenCalled();
      }
    });
  });

  describe('contenido', function () {
    it('lista los eventos en orden con fechas, quién registró, entrega, custodia, nota y referencia', async function () {
      await abrir();

      const eventos = within(
        await within(panel(7)).findByRole('list', { name: 'Historial de la excepción #7' }),
      ).getAllByRole('listitem');
      expect(
        eventos.map(function (evento) {
          return evento.getAttribute('aria-label');
        }),
      ).toEqual([
        `Abierta el ${formatearFechaHora('2026-11-18T15:00:00.000Z')}`,
        `Entregado a la bodega el ${formatearFechaHora('2026-11-19T09:00:00.000Z')}`,
        `Devuelta al cliente el ${formatearFechaHora('2026-11-19T15:30:00.000Z')}`,
      ]);
      const apertura = normalizar(eventos[0].textContent);
      expect(apertura).toContain('RegistróMario Ruiz');
      expect(apertura).toContain('CustodiaCon Carlos Pérez');
      expect(apertura).not.toContain('Nota');
      const entrega = normalizar(eventos[1].textContent);
      expect(entrega).toContain(
        `Fecha del hecho${normalizar(formatearFechaHora('2026-11-19T09:00:00.000Z'))}`,
      );
      expect(entrega).toContain(
        `Registrado${normalizar(formatearFechaHora('2026-11-19T09:05:00.000Z'))}`,
      );
      expect(entrega).toContain('RegistróLaura Gómez');
      expect(entrega).toContain('EntregóCarlos Pérez');
      expect(entrega).toContain('RecibióMario Ruiz');
      expect(entrega).toContain('CustodiaCon Mario Ruiz');
      expect(entrega).toContain('NotaEntregó el efectivo en la bodega');
      expect(entrega).not.toContain('Referencia');
      const devolucion = normalizar(eventos[2].textContent);
      expect(devolucion).toContain('EntregóMario Ruiz');
      expect(devolucion).toContain('ReferenciaREC-55');
      expect(devolucion).not.toContain('Custodia');
    });

    it('muestra el reembolso con monto, medio, fecha, referencia y quién entregó y registró', async function () {
      await abrir();

      const reembolso = await within(panel(7)).findByRole('region', { name: 'Reembolso' });
      const texto = normalizar(reembolso.textContent);
      expect(texto).toContain(`Monto${normalizar(formatearPesos(15000.5))}`);
      expect(texto).toContain('MedioTransferencia');
      expect(texto).toContain(
        `Fecha de devolución${normalizar(formatearFechaHora('2026-11-19T15:30:00.000Z'))}`,
      );
      expect(texto).toContain('ReferenciaREC-55');
      expect(texto).toContain('Entregó el dineroMario Ruiz');
      expect(texto).toContain('RegistróLaura Gómez');
    });

    it('sin reembolso no muestra esa sección, y un evento de carga histórica lo indica', async function () {
      detalleSimulado.mockResolvedValue({
        ...DETALLE,
        reembolso: null,
        eventos: [{ ...DETALLE.eventos[0], registradoPor: null }],
      });
      await abrir();

      const [evento] = within(
        await within(panel(7)).findByRole('list', { name: 'Historial de la excepción #7' }),
      ).getAllByRole('listitem');
      expect(normalizar(evento.textContent)).toContain('RegistróCarga del historial');
      expect(within(panel(7)).queryByRole('region', { name: 'Reembolso' })).not.toBeInTheDocument();
    });

    it('sin eventos lo indica', async function () {
      detalleSimulado.mockResolvedValue({ ...DETALLE, eventos: [], reembolso: null });
      await abrir();

      expect(
        await within(panel(7)).findByText('Esta excepción no tiene eventos registrados.'),
      ).toBeInTheDocument();
    });

    it('no ofrece acciones para resolver', async function () {
      await abrir();
      await within(panel(7)).findByRole('list');

      expect(within(panel(7)).queryByRole('button')).not.toBeInTheDocument();
      expect(within(panel(7)).queryByRole('textbox')).not.toBeInTheDocument();
    });
  });

  describe('estados', function () {
    it('muestra la carga dentro del panel', async function () {
      detalleSimulado.mockReturnValue(new Promise(function () {}));
      await abrir();

      expect(within(panel(7)).getByRole('status')).toHaveTextContent(
        'Cargando detalle de la excepción…',
      );
    });

    it('si falla muestra el error y Reintentar vuelve a consultar solo el detalle', async function () {
      detalleSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el detalle']))
        .mockResolvedValueOnce(DETALLE);
      const usuario = await abrir();

      const alerta = await within(panel(7)).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el detalle');
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await within(panel(7)).findByRole('list')).toBeInTheDocument();
      expect(detalleSimulado).toHaveBeenCalledTimes(2);
      expect(listarSimulado).toHaveBeenCalledTimes(1);
    });

    it('una excepción inexistente lo indica sin reintento', async function () {
      detalleSimulado.mockRejectedValue(new ErrorApi(404, ['La excepción de pago no existe']));
      await abrir();

      expect(await within(panel(7)).findByRole('alert')).toHaveTextContent(
        'Esta excepción ya no existe.',
      );
      expect(within(panel(7)).queryByRole('button')).not.toBeInTheDocument();
      await waitFor(function () {
        expect(detalleSimulado).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('la lista no estira las tarjetas vecinas al abrir un detalle', async function () {
    renderizarComo(ENCARGADA, '/cobros/excepciones');
    await tarjeta(31);

    expect(screen.getByRole('list', { name: 'Excepciones de pagos' })).toHaveClass('items-start');
  });
});
