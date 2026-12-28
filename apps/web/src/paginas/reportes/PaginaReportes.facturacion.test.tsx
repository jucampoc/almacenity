import type { ReporteVentas, VentasDelDia } from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  obtenerReporteProductos,
  obtenerReporteUtilidad,
  obtenerReporteVentas,
} from '../../api/reportes';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { buscarEstado } from '../../pruebas/consultas';

vi.mock('../../api/reportes', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/reportes')>();
  return {
    ...original,
    obtenerReporteVentas: vi.fn(),
    obtenerReporteUtilidad: vi.fn(),
    obtenerReporteProductos: vi.fn(),
  };
});

const ventasSimulado = vi.mocked(obtenerReporteVentas);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RUTA = '/reportes/facturacion?desde=2026-10-01&hasta=2026-10-31';
const DIA_BOGOTA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: 'America/Bogota',
});
const DUENO_SIN_COSTOS: UsuarioDePrueba = {
  id: 1,
  nombre: 'Dueño',
  rolPredeterminado: 'dueno',
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
    return permiso !== 'costos.ver';
  }),
};

function crearDias(cantidad: number): VentasDelDia[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    return {
      fecha: `2026-10-${String(indice + 1).padStart(2, '0')}`,
      cantidad: indice + 1,
      total: 1000 * (indice + 1) + 0.5,
    };
  });
}

function crearReporte(dias: VentasDelDia[], cambios: Partial<ReporteVentas> = {}): ReporteVentas {
  return {
    desde: '2026-10-01',
    hasta: '2026-10-31',
    cantidad: dias.length === 0 ? 0 : 42,
    total: dias.length === 0 ? 0 : 777777.77,
    dias,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function dia(fecha: string): string {
  return normalizar(DIA_BOGOTA.format(new Date(`${fecha}T17:00:00.000Z`)));
}

function seccion() {
  return screen.getByRole('region', { name: 'Facturación por período' });
}

function tabla() {
  return screen.getByRole('table', { name: 'Subtotales por día' });
}

function diasVisibles() {
  return within(tabla())
    .getAllByRole('row')
    .slice(1)
    .map(function (fila) {
      return normalizar(within(fila).getByRole('rowheader').textContent);
    });
}

function paginacion() {
  return screen.queryByRole('navigation', { name: 'Páginas de subtotales por día' });
}

function abrir(ruta = RUTA) {
  return renderizarComo(DUENO_SIN_COSTOS, ruta);
}

describe('PaginaReportes: vista compacta de facturación', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    ventasSimulado.mockReset();
    vi.mocked(obtenerReporteUtilidad).mockReset();
    vi.mocked(obtenerReporteProductos).mockReset();
    ventasSimulado.mockResolvedValue(crearReporte(crearDias(3)));
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('resumen y gráfica', function () {
    it('el resumen destaca primero el total facturado y luego la cantidad, tal como llegan', async function () {
      abrir();

      const resumen = await screen.findByLabelText('Resumen del período');
      const terminos = within(resumen).getAllByRole('term');
      expect(
        terminos.map(function (termino) {
          return termino.textContent;
        }),
      ).toEqual(['Total facturado', 'Facturas']);
      expect(
        within(resumen)
          .getAllByRole('definition')
          .map(function (valor) {
            return normalizar(valor.textContent);
          }),
      ).toEqual([normalizar(formatearPesos(777777.77)), '42']);
      expect(resumen.firstElementChild).toHaveClass('border-l-primario');
      expect(resumen).toHaveClass('grid', 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)]');
    });

    it('la gráfica diaria usa los totales de cada día, con leyenda, unidad y datos accesibles', async function () {
      abrir();

      const figura = await within(seccion()).findByRole('figure', { name: 'Facturación por día' });
      expect(figura).toHaveTextContent('Pesos (COP) facturados cada día · 42 facturas');
      expect(within(figura).getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Ventas');
      const datos = within(figura).getByRole('table', { name: 'Facturación por día' });
      expect(
        within(datos)
          .getAllByRole('row')
          .slice(1)
          .map(function (fila) {
            return normalizar(fila.textContent);
          }),
      ).toEqual([
        `${dia('2026-10-01')}${normalizar(formatearPesos(1000.5))}`,
        `${dia('2026-10-02')}${normalizar(formatearPesos(2000.5))}`,
        `${dia('2026-10-03')}${normalizar(formatearPesos(3000.5))}`,
      ]);
      expect(figura).toHaveTextContent(`Día más alto: ${dia('2026-10-03')}`);
      expect(figura).toHaveClass('p-3');
      for (const columna of figura.querySelectorAll('[data-serie="ventas"]')) {
        expect(columna).toHaveClass('bg-primario', 'motion-safe:animate-crecer-columna');
        expect(columna).toHaveClass('motion-reduce:animate-none');
      }
    });

    it('la gráfica incluye todos los días aunque la tabla esté paginada', async function () {
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(15)));
      abrir();

      const figura = await within(seccion()).findByRole('figure', { name: 'Facturación por día' });
      expect(within(within(figura).getByRole('table')).getAllByRole('row').slice(1)).toHaveLength(
        15,
      );
      expect(figura.querySelectorAll('[data-serie="ventas"]')).toHaveLength(15);
      expect(diasVisibles()).toHaveLength(10);
    });

    it('sin facturas muestra el vacío sin resumen, gráfica ni tabla', async function () {
      ventasSimulado.mockResolvedValue(crearReporte([]));
      abrir();

      expect(
        await within(seccion()).findByText('No hay facturas en este período'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('figure')).not.toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Resumen del período')).not.toBeInTheDocument();
      expect(paginacion()).not.toBeInTheDocument();
    });
  });

  describe('paginación de la tabla', function () {
    it('con 1 fila la muestra sin controles de página', async function () {
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(1)));
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      expect(diasVisibles()).toEqual([dia('2026-10-01')]);
      expect(seccion()).toHaveTextContent('1 día con facturas');
      expect(paginacion()).not.toBeInTheDocument();
    });

    it('con 10 filas las muestra todas en una sola página', async function () {
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(10)));
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      expect(diasVisibles()).toHaveLength(10);
      expect(seccion()).toHaveTextContent('Días 1 a 10 de 10 con facturas');
      expect(paginacion()).not.toBeInTheDocument();
    });

    it('con 11 filas muestra 10, permite avanzar a la última y retroceder, y deshabilita los extremos', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const dias = crearDias(11);
      ventasSimulado.mockResolvedValue(crearReporte(dias));
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      const controles = paginacion() as HTMLElement;
      const anterior = within(controles).getByRole('button', { name: 'Página anterior' });
      const siguiente = within(controles).getByRole('button', { name: 'Página siguiente' });
      expect(diasVisibles()).toEqual(
        dias.slice(0, 10).map(function (d) {
          return dia(d.fecha);
        }),
      );
      expect(controles).toHaveTextContent('Página 1 de 2');
      expect(anterior).toBeDisabled();
      expect(siguiente).toBeEnabled();
      expect(anterior).toHaveClass('min-h-control');

      await usuario.click(siguiente);

      expect(diasVisibles()).toEqual([dia('2026-10-11')]);
      expect(controles).toHaveTextContent('Página 2 de 2');
      expect(seccion()).toHaveTextContent('Días 11 a 11 de 11 con facturas');
      expect(siguiente).toBeDisabled();
      expect(anterior).toBeEnabled();

      await usuario.click(anterior);

      expect(diasVisibles()).toHaveLength(10);
      expect(controles).toHaveTextContent('Página 1 de 2');
      expect(within(controles).getByText('Página 1 de 2')).toHaveAttribute('aria-live', 'polite');
    });

    it('nunca muestra más de 10 filas y conserva el orden recibido en todas las páginas', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const dias = crearDias(25).reverse();
      ventasSimulado.mockResolvedValue(crearReporte(dias));
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      const vistos: string[] = [];
      const tamanos: number[] = [];
      for (let pagina = 1; pagina <= 3; pagina += 1) {
        expect(paginacion()).toHaveTextContent(`Página ${pagina} de 3`);
        const visibles = diasVisibles();
        tamanos.push(visibles.length);
        vistos.push(...visibles);
        if (pagina < 3) {
          await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
        }
      }

      expect(tamanos).toEqual([10, 10, 5]);
      expect(Math.max(...tamanos)).toBeLessThanOrEqual(10);
      expect(vistos).toEqual(
        dias.map(function (d) {
          return dia(d.fecha);
        }),
      );
      expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
    });

    it('al cambiar las fechas vuelve a la primera página', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(21)));
      abrir();
      await screen.findByRole('table', { name: 'Subtotales por día' });
      await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
      await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
      expect(paginacion()).toHaveTextContent('Página 3 de 3');

      fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-10-02' } });

      await waitFor(function () {
        expect(ventasSimulado).toHaveBeenLastCalledWith({
          desde: '2026-10-02',
          hasta: '2026-10-31',
        });
      });
      expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
      expect(diasVisibles()[0]).toBe(dia('2026-10-01'));
      expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    });

    it('si al recargar el mismo rango hay menos días, ajusta la página a la última disponible', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(21)));
      abrir();
      await screen.findByRole('table', { name: 'Subtotales por día' });
      await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
      await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
      expect(paginacion()).toHaveTextContent('Página 3 de 3');
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(12)));

      act(function () {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });

      expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
      expect(diasVisibles()).toEqual([dia('2026-10-11'), dia('2026-10-12')]);
      expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
      act(function () {
        focusManager.setFocused(undefined);
      });
    });

    it('agrupa resumen y gráfica en una columna y pone los días visibles junto a los controles', async function () {
      ventasSimulado.mockResolvedValue(crearReporte(crearDias(12)));
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      const resumen = screen.getByLabelText('Resumen del período');
      const figura = within(seccion()).getByRole('figure', { name: 'Facturación por día' });
      expect(resumen.parentElement).toBe(figura.parentElement);
      const rejilla = resumen.parentElement?.parentElement as HTMLElement;
      expect(rejilla).toHaveClass('grid', 'grid-cols-1', 'lg:grid-cols-2');
      expect(rejilla).toContainElement(tabla());
      const pie = (paginacion() as HTMLElement).parentElement as HTMLElement;
      expect(pie).toHaveTextContent('Días 1 a 10 de 12 con facturas');
      expect(pie).toHaveClass('flex-col', 'sm:flex-row');
    });

    it('la tabla queda en un contenedor desplazable, enfocable y con nombre propio', async function () {
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      const contenedor = screen.getByRole('region', { name: 'Subtotales por día, desplazable' });
      expect(contenedor).toContainElement(tabla());
      expect(contenedor).toHaveClass('overflow-x-auto');
      expect(contenedor).toHaveAttribute('tabindex', '0');
    });
  });

  describe('estados', function () {
    it('muestra la carga dentro de la sección', async function () {
      ventasSimulado.mockReturnValue(new Promise(function () {}));
      abrir();

      expect(await buscarEstado(seccion())).toHaveTextContent('Cargando facturación…');
      expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    });

    it('si falla muestra el error y Reintentar vuelve a la primera página con los datos', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      ventasSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la facturación']))
        .mockResolvedValueOnce(crearReporte(crearDias(12)));
      abrir();

      const alerta = await within(seccion()).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la facturación');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
      expect(diasVisibles()).toHaveLength(10);
      expect(ventasSimulado).toHaveBeenCalledTimes(2);
    });
  });
});
