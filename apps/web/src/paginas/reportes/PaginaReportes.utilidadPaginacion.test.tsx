import type { ReporteUtilidad, ReporteVentas, UtilidadDelDia } from '@almacenity/tipos';
import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const utilidadSimulado = vi.mocked(obtenerReporteUtilidad);
const ventasSimulado = vi.mocked(obtenerReporteVentas);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RUTA = '/reportes/facturacion?desde=2026-10-01&hasta=2026-10-31';
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DIA_BOGOTA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: 'America/Bogota',
});

function crearDias(cantidad: number): UtilidadDelDia[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    const n = indice + 1;
    return {
      fecha: `2026-10-${String(n).padStart(2, '0')}`,
      ventasBrutas: 1000 * n + 0.1,
      creditosAprobados: n,
      ventasNetas: 999 * n,
      costoVendido: 500 * n + 0.05,
      utilidadBruta: -n,
    };
  });
}

function crearUtilidad(dias: UtilidadDelDia[]): ReporteUtilidad {
  return {
    desde: '2026-10-01',
    hasta: '2026-10-31',
    ventasBrutas: 1,
    creditosAprobados: 2,
    ventasNetas: 3,
    costoVendido: 4,
    utilidadBruta: 5,
    margen: 0.5,
    lineasSinCosto: 0,
    dias,
  };
}

function crearVentas(dias: number): ReporteVentas {
  return {
    desde: '2026-10-01',
    hasta: '2026-10-31',
    cantidad: dias,
    total: 100 * dias,
    dias: Array.from({ length: dias }, function (_valor, indice) {
      return { fecha: `2026-10-${String(indice + 1).padStart(2, '0')}`, cantidad: 1, total: 100 };
    }),
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function pesos(valor: number): string {
  return normalizar(formatearPesos(valor));
}

function dia(fecha: string): string {
  return normalizar(DIA_BOGOTA.format(new Date(`${fecha}T17:00:00.000Z`)));
}

function seccion() {
  return screen.getByRole('region', { name: 'Utilidad bruta' });
}

function filas() {
  return within(within(seccion()).getByRole('table', { name: 'Utilidad por día' }))
    .getAllByRole('row')
    .slice(1);
}

function diasVisibles() {
  return filas().map(function (fila) {
    return normalizar(within(fila).getByRole('rowheader').textContent);
  });
}

function controles() {
  return within(seccion()).queryByRole('navigation', { name: 'Páginas de utilidad por día' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

async function abrir(dias: number) {
  utilidadSimulado.mockResolvedValue(crearUtilidad(crearDias(dias)));
  renderizarComo(DUENO, RUTA);
  if (dias > 0) {
    await within(await screen.findByRole('region', { name: 'Utilidad bruta' })).findByRole(
      'table',
      { name: 'Utilidad por día' },
    );
  }
}

describe('PaginaReportes: paginación de la utilidad por día', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    utilidadSimulado.mockReset();
    ventasSimulado.mockReset();
    vi.mocked(obtenerReporteProductos).mockReset();
    ventasSimulado.mockResolvedValue(crearVentas(2));
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('con 0 filas conserva el estado vacío sin tabla ni controles', async function () {
    await abrir(0);

    expect(
      await within(await screen.findByRole('region', { name: 'Utilidad bruta' })).findByText(
        'No hay entregas ni devoluciones en este período',
      ),
    ).toBeInTheDocument();
    expect(within(seccion()).queryByRole('table')).not.toBeInTheDocument();
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 1 fila la muestra sin controles de paginación', async function () {
    await abrir(1);

    expect(diasVisibles()).toEqual([dia('2026-10-01')]);
    expect(seccion()).toHaveTextContent('1 día con entregas o devoluciones');
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 10 filas las muestra todas sin controles de paginación', async function () {
    await abrir(10);

    expect(diasVisibles()).toHaveLength(10);
    expect(seccion()).toHaveTextContent('Días 1 a 10 de 10 con entregas o devoluciones');
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 11 filas avanza y retrocede, indica la página y deshabilita los extremos', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await abrir(11);

    expect(diasVisibles()).toHaveLength(10);
    expect(controles()).toHaveTextContent('Página 1 de 2');
    expect(boton('Página anterior')).toBeDisabled();
    expect(boton('Página siguiente')).toBeEnabled();

    await usuario.click(boton('Página siguiente'));

    expect(diasVisibles()).toEqual([dia('2026-10-11')]);
    expect(controles()).toHaveTextContent('Página 2 de 2');
    expect(seccion()).toHaveTextContent('Días 11 a 11 de 11 con entregas o devoluciones');
    expect(boton('Página siguiente')).toBeDisabled();
    expect(boton('Página anterior')).toBeEnabled();

    await usuario.click(boton('Página anterior'));

    expect(diasVisibles()).toEqual(
      crearDias(10).map(function (d) {
        return dia(d.fecha);
      }),
    );
    expect(controles()).toHaveTextContent('Página 1 de 2');
    expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('con más de 20 filas nunca muestra más de 10 y conserva el orden y los valores de la api', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dias = crearDias(25).reverse();
    utilidadSimulado.mockResolvedValue(crearUtilidad(dias));
    renderizarComo(DUENO, RUTA);
    await within(await screen.findByRole('region', { name: 'Utilidad bruta' })).findByRole(
      'table',
      { name: 'Utilidad por día' },
    );

    const vistas: string[][] = [];
    const tamanos: number[] = [];
    for (let pagina = 1; pagina <= 3; pagina += 1) {
      expect(controles()).toHaveTextContent(`Página ${pagina} de 3`);
      tamanos.push(filas().length);
      vistas.push(
        ...filas().map(function (fila) {
          return [within(fila).getByRole('rowheader'), ...within(fila).getAllByRole('cell')].map(
            function (celda) {
              return normalizar(celda.textContent);
            },
          );
        }),
      );
      if (pagina < 3) {
        await usuario.click(boton('Página siguiente'));
      }
    }

    expect(tamanos).toEqual([10, 10, 5]);
    expect(Math.max(...tamanos)).toBeLessThanOrEqual(10);
    expect(vistas).toEqual(
      dias.map(function (d) {
        return [
          dia(d.fecha),
          pesos(d.ventasBrutas),
          pesos(d.creditosAprobados),
          pesos(d.ventasNetas),
          pesos(d.costoVendido),
          pesos(d.utilidadBruta),
        ];
      }),
    );
    expect(boton('Página siguiente')).toBeDisabled();
  });

  it('al cambiar el rango vuelve a la primera página', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await abrir(21);
    await usuario.click(boton('Página siguiente'));
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 3 de 3');

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-30' } });

    await waitFor(function () {
      expect(utilidadSimulado).toHaveBeenLastCalledWith({
        desde: '2026-10-01',
        hasta: '2026-10-30',
      });
    });
    expect(await within(seccion()).findByText('Página 1 de 3')).toBeInTheDocument();
    expect(diasVisibles()[0]).toBe(dia('2026-10-01'));
    expect(boton('Página anterior')).toBeDisabled();
  });

  it('si al recargar el mismo rango hay menos días, ajusta la página a la última disponible', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await abrir(21);
    await usuario.click(boton('Página siguiente'));
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 3 de 3');
    utilidadSimulado.mockResolvedValue(crearUtilidad(crearDias(12)));

    act(function () {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(await within(seccion()).findByText('Página 2 de 2')).toBeInTheDocument();
    expect(diasVisibles()).toEqual([dia('2026-10-11'), dia('2026-10-12')]);
    expect(boton('Página siguiente')).toBeDisabled();
    act(function () {
      focusManager.setFocused(undefined);
    });
  });

  it('la paginación de utilidad es independiente de la de facturación', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    ventasSimulado.mockResolvedValue(crearVentas(15));
    await abrir(15);
    await screen.findByRole('navigation', { name: 'Páginas de subtotales por día' });

    await usuario.click(boton('Página siguiente'));

    expect(controles()).toHaveTextContent('Página 2 de 2');
    expect(
      screen.getByRole('navigation', { name: 'Páginas de subtotales por día' }),
    ).toHaveTextContent('Página 1 de 2');
  });
});
