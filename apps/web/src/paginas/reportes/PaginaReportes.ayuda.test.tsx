import type { ReporteProductos, ReporteUtilidad, ReporteVentas } from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../../api/reportes';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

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
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DUENO_SIN_COSTOS: UsuarioDePrueba = {
  ...DUENO,
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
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
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('explica la facturación por fecha de factura y que no equivale a dinero cobrado', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(
        await screen.findByRole('button', { name: 'Información sobre facturación' }),
      );

      const nota = screen.getByRole('dialog', { name: '¿Qué significa facturación?' });
      expect(nota).toHaveAccessibleDescription(
        'Esto suma las facturas hechas en estas fechas, sin contar las anuladas. No significa que ya te hayan pagado todo.',
      );
    });

    it('explica la utilidad bruta, que no es la ganancia final y sus criterios de fecha', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(
        await screen.findByRole('button', { name: 'Información sobre utilidad bruta' }),
      );

      const nota = screen.getByRole('dialog', { name: '¿Qué significa utilidad bruta?' });
      expect(nota).toHaveAccessibleDescription(
        'Es lo que queda después de restar lo que costaron los productos y el dinero devuelto por devoluciones aprobadas. Todavía faltan otros gastos, como el arriendo y los sueldos.',
      );
    });

    it('explica el margen sin cambiar la cifra que entrega la api', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);

      await usuario.click(await screen.findByRole('button', { name: 'Información sobre margen' }));

      expect(
        screen.getByRole('dialog', { name: '¿Qué significa margen?' }),
      ).toHaveAccessibleDescription(
        'De cada $100 que quedan después de las devoluciones, aquí ves cuánto queda al restar lo que costaron los productos. Por ejemplo, 25 % quiere decir que te quedan $25. Si no hubo ventas, no se puede calcular.',
      );
      const tarjeta = boton('margen').closest('dl') as HTMLElement;
      expect(
        normalizar(within(tarjeta).getAllByRole('definition')[0].textContent).replace(/\s/g, ''),
      ).toBe('31,03%');
    });

    it('la explicación flota fuera de la tarjeta sin cambiar su contenido y solo hay una abierta', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);
      await screen.findByRole('button', { name: 'Información sobre margen' });
      const tarjeta = boton('facturación').closest('dl') as HTMLElement;
      const rejilla = tarjeta.parentElement as HTMLElement;
      const textoTarjeta = tarjeta.textContent;
      const textoRejilla = rejilla.textContent;

      await usuario.click(boton('facturación'));

      const panel = screen.getByRole('dialog', { name: '¿Qué significa facturación?' });
      expect(panel.parentElement).toBe(document.body);
      expect(rejilla).not.toContainElement(panel);
      expect(tarjeta.textContent).toBe(textoTarjeta);
      expect(rejilla.textContent).toBe(textoRejilla);
      expect(normalizar(within(tarjeta).getAllByRole('definition')[0].textContent)).toBe(
        normalizar(formatearPesos(350000.5)),
      );

      await usuario.click(boton('margen'));

      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(screen.getByRole('dialog')).toHaveAccessibleName('¿Qué significa margen?');
    });

    it('las explicaciones evitan términos técnicos y no hablan de criterios de fecha', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes${RANGO}`);
      await screen.findByRole('button', { name: 'Información sobre margen' });

      for (const tema of ['facturación', 'utilidad bruta', 'margen']) {
        await usuario.click(boton(tema));
        const texto = screen.getByRole('dialog').textContent ?? '';
        expect(texto).not.toMatch(
          /fecha de entrega|fecha de factura|resolución|ventas netas|créditos|anuladas emitidas/i,
        );
        await usuario.keyboard('{Escape}');
      }
    });

    it('con costos.ver muestra aparte una nota breve sobre las fechas', async function () {
      renderizarComo(DUENO, `/reportes${RANGO}`);

      expect(
        await screen.findByText(
          'La facturación cuenta las facturas por su fecha. La utilidad cuenta los pedidos por el día en que se entregaron. Por eso las dos cifras pueden no coincidir.',
        ),
      ).toBeInTheDocument();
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
      expect(screen.queryByText(/La utilidad cuenta los pedidos/)).not.toBeInTheDocument();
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
      expect(screen.getByRole('dialog', { name: '¿Qué significa facturación?' })).toHaveTextContent(
        'No significa que ya te hayan pagado todo.',
      );
      expect(resumen).not.toContainElement(screen.getByRole('dialog'));

      const utilidad = await screen.findByLabelText('Resumen de utilidad');
      await usuario.click(
        within(utilidad).getByRole('button', { name: 'Información sobre utilidad bruta' }),
      );
      expect(screen.getByRole('dialog')).toHaveAccessibleName('¿Qué significa utilidad bruta?');
      await usuario.click(
        within(utilidad).getByRole('button', { name: 'Información sobre margen' }),
      );
      expect(screen.getByRole('dialog')).toHaveAccessibleName('¿Qué significa margen?');
      expect(utilidad).not.toContainElement(screen.getByRole('dialog'));
    });

    it('con teclado abre y cierra con Escape devolviendo el foco', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderizarComo(DUENO, `/reportes/facturacion${RANGO}`);
      const resumen = await screen.findByLabelText('Resumen del período');
      const informacion = within(resumen).getByRole('button', {
        name: 'Información sobre facturación',
      });

      act(function () {
        informacion.focus();
      });
      await usuario.keyboard('{Enter}');
      expect(screen.getByRole('dialog')).toHaveFocus();
      await usuario.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(informacion).toHaveFocus();
    });
  });
});
