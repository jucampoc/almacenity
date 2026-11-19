import type {
  PerfilUsuario,
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
  UsuarioSesion,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../../api/reportes';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/reportes', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/reportes')>();
  return {
    ...original,
    obtenerReporteVentas: vi.fn(),
    obtenerReporteUtilidad: vi.fn(),
    obtenerReporteProductos: vi.fn(),
  };
});

const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RANGO = '?desde=2026-11-01&hasta=2026-11-18';
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño', rol: 'dueno' };
const DUENO_SIN_COSTOS: PerfilUsuario = {
  ...DUENO,
  permisos: PERMISOS_POR_ROL.dueno.filter(function (permiso) {
    return permiso !== 'costos.ver';
  }),
};

const VENTAS: ReporteVentas = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  cantidad: 7,
  total: 350000.5,
  dias: [{ fecha: '2026-11-03', cantidad: 7, total: 350000.5 }],
};

const UTILIDAD: ReporteUtilidad = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  ventasBrutas: 300000,
  creditosAprobados: 10000,
  ventasNetas: 290000,
  costoVendido: 200000,
  utilidadBruta: 90000,
  margen: 0.3103,
  lineasSinCosto: 0,
  dias: [
    {
      fecha: '2026-11-04',
      ventasBrutas: 300000,
      creditosAprobados: 10000,
      ventasNetas: 290000,
      costoVendido: 200000,
      utilidadBruta: 90000,
    },
  ],
};

const PRODUCTOS: ReporteProductos = {
  desde: '2026-11-01',
  hasta: '2026-11-18',
  limite: 20,
  total: 0,
  productos: [],
};

function boton(tema: string) {
  return screen.getByRole('button', { name: `Información sobre ${tema}` });
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

describe('PaginaReportes: explicaciones de las cifras', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    vi.mocked(obtenerReporteVentas).mockReset();
    vi.mocked(obtenerReporteUtilidad).mockReset();
    vi.mocked(obtenerReporteProductos).mockReset();
    vi.mocked(obtenerReporteVentas).mockResolvedValue(VENTAS);
    vi.mocked(obtenerReporteUtilidad).mockResolvedValue(UTILIDAD);
    vi.mocked(obtenerReporteProductos).mockResolvedValue(PRODUCTOS);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('Resumen', function () {
    it('cada tarjeta principal tiene su botón de información cerrado', async function () {
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await screen.findByRole('button', { name: 'Información sobre margen' });
      for (const tema of ['facturación', 'utilidad bruta', 'margen']) {
        expect(boton(tema)).toHaveAttribute('aria-expanded', 'false');
      }
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('explica la facturación por fecha de factura y que no equivale a dinero cobrado', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(
        await screen.findByRole('button', { name: 'Información sobre facturación' }),
      );

      const nota = screen.getByRole('note', { name: 'Qué significa facturación' });
      expect(nota).toHaveTextContent('Suma de las facturas no anuladas emitidas en el período');
      expect(nota).toHaveTextContent('fecha de cada factura');
      expect(nota).toHaveTextContent('no significa que todo ese dinero ya se haya cobrado');
    });

    it('explica la utilidad bruta, que no es la ganancia final y sus criterios de fecha', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(
        await screen.findByRole('button', { name: 'Información sobre utilidad bruta' }),
      );

      const nota = screen.getByRole('note', { name: 'Qué significa utilidad bruta' });
      expect(nota).toHaveTextContent('Ventas netas menos el costo de los productos vendidos');
      expect(nota).toHaveTextContent('descuentan los créditos de devoluciones aprobadas');
      expect(nota).toHaveTextContent('no es la ganancia final');
      expect(nota).toHaveTextContent('fecha de entrega');
      expect(nota).toHaveTextContent('fecha en que se aprobó la devolución');
      expect(nota).toHaveTextContent('fecha de factura');
    });

    it('explica el margen sin cambiar la cifra que entrega la api', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(await screen.findByRole('button', { name: 'Información sobre margen' }));

      expect(screen.getByRole('note', { name: 'Qué significa margen' })).toHaveTextContent(
        'Qué porcentaje de las ventas netas queda como utilidad bruta',
      );
      const tarjeta = boton('margen').closest('dl') as HTMLElement;
      expect(
        normalizar(within(tarjeta).getAllByRole('definition')[0].textContent).replace(/\s/g, ''),
      ).toBe('31,03%');
    });

    it('abrir una explicación no tapa las otras cifras ni sus botones', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(
        await screen.findByRole('button', { name: 'Información sobre facturación' }),
      );
      await usuario.click(boton('margen'));

      expect(screen.getAllByRole('note')).toHaveLength(2);
      expect(boton('utilidad bruta')).toBeVisible();
      const tarjeta = boton('facturación').closest('dl') as HTMLElement;
      expect(normalizar(within(tarjeta).getAllByRole('definition')[0].textContent)).toBe(
        normalizar(formatearPesos(350000.5)),
      );
    });

    it('sin costos.ver solo explica la facturación y no muestra utilidad ni margen', async function () {
      renderizarComo(DUENO_SIN_COSTOS, `/reportes${RANGO}`);

      expect(
        await screen.findByRole('button', { name: 'Información sobre facturación' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Información sobre utilidad bruta' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Información sobre margen' }),
      ).not.toBeInTheDocument();
      expect(vi.mocked(obtenerReporteUtilidad)).not.toHaveBeenCalled();
    });
  });

  describe('sección Facturación', function () {
    it('el total facturado y las cifras de utilidad tienen sus explicaciones', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);

      const resumen = await screen.findByLabelText('Resumen del período');
      await usuario.click(
        within(resumen).getByRole('button', { name: 'Información sobre facturación' }),
      );
      expect(within(resumen).getByRole('note')).toHaveTextContent('fecha de cada factura');

      const utilidad = await screen.findByLabelText('Resumen de utilidad');
      await usuario.click(
        within(utilidad).getByRole('button', { name: 'Información sobre utilidad bruta' }),
      );
      await usuario.click(
        within(utilidad).getByRole('button', { name: 'Información sobre margen' }),
      );
      expect(within(utilidad).getAllByRole('note')).toHaveLength(2);
    });

    it('con teclado abre y cierra con Escape devolviendo el foco', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);
      const resumen = await screen.findByLabelText('Resumen del período');
      const informacion = within(resumen).getByRole('button', {
        name: 'Información sobre facturación',
      });

      informacion.focus();
      await usuario.keyboard('{Enter}');
      expect(within(resumen).getByRole('note')).toBeInTheDocument();
      await usuario.keyboard('{Escape}');

      expect(within(resumen).queryByRole('note')).not.toBeInTheDocument();
      expect(informacion).toHaveFocus();
    });
  });
});
