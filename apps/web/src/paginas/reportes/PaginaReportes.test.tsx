import type { ReporteVentas } from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { obtenerReporteUtilidad, obtenerReporteVentas } from '../../api/reportes';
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

const reporteSimulado = vi.mocked(obtenerReporteVentas);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DESARROLLADOR: UsuarioDePrueba = {
  id: 9,
  nombre: 'Desarrollador',
  rolPredeterminado: 'desarrollador',
};
const EMPACADOR: UsuarioDePrueba = { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' };
const ENCARGADA_CON_REPORTES: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada',
  rolPredeterminado: 'encargada',
  permisos: [...PERMISOS_ROL_PREDETERMINADO.encargada, 'reportes.ver'],
};
const DUENO_SIN_COSTOS: UsuarioDePrueba = {
  ...DUENO,
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
    return permiso !== 'costos.ver';
  }),
};
const DUENO_SIN_REPORTES: UsuarioDePrueba = {
  ...DUENO,
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
    return permiso !== 'reportes.ver';
  }),
};
const MENSAJE_INVERTIDO = 'La fecha desde no puede ser posterior a la fecha hasta';
const MENSAJE_INCOMPLETO = 'Elige una fecha desde y una fecha hasta válidas';
const DIA_BOGOTA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: 'America/Bogota',
});

function crearReporte(cambios: Partial<ReporteVentas> = {}): ReporteVentas {
  return {
    desde: '2026-11-01',
    hasta: '2026-11-18',
    cantidad: 5,
    total: 350000.3,
    dias: [
      { fecha: '2026-11-15', cantidad: 3, total: 300000.1 },
      { fecha: '2026-11-01', cantidad: 2, total: 50000.2 },
    ],
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function campo(nombre: 'Desde' | 'Hasta') {
  return screen.getByLabelText(nombre);
}

function busqueda(enrutador: ReturnType<typeof renderizarComo>) {
  return Object.fromEntries(new URLSearchParams(enrutador.state.location.search));
}

function abrir(ruta = '/reportes/facturacion', usuario: UsuarioDePrueba = DUENO_SIN_COSTOS) {
  return renderizarComo(usuario, ruta);
}

describe('PaginaReportes: facturación por período', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    reporteSimulado.mockReset();
    reporteSimulado.mockResolvedValue(crearReporte());
    vi.mocked(obtenerReporteUtilidad).mockReset();
    vi.mocked(obtenerReporteUtilidad).mockReturnValue(new Promise(function () {}));
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('rango inicial', function () {
    it('al abrir usa del primer día del mes a hoy, consulta y lo escribe en la URL', async function () {
      const enrutador = abrir();

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Reportes' }),
      ).toBeInTheDocument();
      expect(campo('Desde')).toHaveValue('2026-11-01');
      expect(campo('Hasta')).toHaveValue('2026-11-18');
      await waitFor(function () {
        expect(busqueda(enrutador)).toEqual({ desde: '2026-11-01', hasta: '2026-11-18' });
      });
      expect(enrutador.state.location.pathname).toBe('/reportes/facturacion');
      expect(reporteSimulado).toHaveBeenCalledTimes(1);
      expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-11-01', hasta: '2026-11-18' });
    });

    it('calcula el mes y el día en hora de Bogotá, no en UTC', async function () {
      vi.setSystemTime(new Date('2026-12-01T04:30:00.000Z'));
      abrir();

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-11-01', hasta: '2026-11-30' });
      });
      expect(campo('Desde')).toHaveValue('2026-11-01');
      expect(campo('Hasta')).toHaveValue('2026-11-30');
    });

    it('el primer día del mes consulta un solo día', async function () {
      vi.setSystemTime(new Date('2026-11-01T05:00:00.000Z'));
      abrir();

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-11-01', hasta: '2026-11-01' });
      });
    });
  });

  describe('filtros y URL', function () {
    it('usa las fechas de la URL al recargar o compartir, sin reemplazarlas', async function () {
      const enrutador = abrir('/reportes/facturacion?desde=2026-10-05&hasta=2026-10-20');

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-10-05', hasta: '2026-10-20' });
      });
      expect(reporteSimulado).toHaveBeenCalledTimes(1);
      expect(campo('Desde')).toHaveValue('2026-10-05');
      expect(campo('Hasta')).toHaveValue('2026-10-20');
      expect(busqueda(enrutador)).toEqual({ desde: '2026-10-05', hasta: '2026-10-20' });
    });

    it('completa en la URL solo la fecha que falta y conserva otros parámetros', async function () {
      const enrutador = abrir('/reportes/facturacion?desde=2026-10-05&vista=diaria');

      await waitFor(function () {
        expect(busqueda(enrutador)).toEqual({
          desde: '2026-10-05',
          hasta: '2026-11-18',
          vista: 'diaria',
        });
      });
      expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-10-05', hasta: '2026-11-18' });
    });

    it('con solo hasta en la URL completa desde y conserva hasta', async function () {
      const enrutador = abrir('/reportes/facturacion?hasta=2026-11-10');

      await waitFor(function () {
        expect(busqueda(enrutador)).toEqual({ desde: '2026-11-01', hasta: '2026-11-10' });
      });
      expect(reporteSimulado).toHaveBeenCalledWith({ desde: '2026-11-01', hasta: '2026-11-10' });
      expect(reporteSimulado).not.toHaveBeenCalledWith({
        desde: '2026-11-01',
        hasta: '2026-11-18',
      });
    });

    it('cambiar Desde y Hasta actualiza la URL y consulta con las fechas nuevas', async function () {
      const enrutador = abrir('/reportes/facturacion?desde=2026-11-01&hasta=2026-11-18');
      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenCalledTimes(1);
      });

      fireEvent.change(campo('Desde'), { target: { value: '2026-09-10' } });

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenLastCalledWith({
          desde: '2026-09-10',
          hasta: '2026-11-18',
        });
      });
      expect(busqueda(enrutador)).toEqual({ desde: '2026-09-10', hasta: '2026-11-18' });

      fireEvent.change(campo('Hasta'), { target: { value: '2026-09-30' } });

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenLastCalledWith({
          desde: '2026-09-10',
          hasta: '2026-09-30',
        });
      });
      expect(busqueda(enrutador)).toEqual({ desde: '2026-09-10', hasta: '2026-09-30' });
      expect(campo('Desde')).toHaveValue('2026-09-10');
      expect(campo('Hasta')).toHaveValue('2026-09-30');
      expect(reporteSimulado).toHaveBeenCalledTimes(3);
    });

    it('una fecha imposible en la URL pide fechas válidas y no consulta', async function () {
      abrir('/reportes/facturacion?desde=2026-02-30&hasta=2026-03-10');

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_INCOMPLETO);
      expect(campo('Desde')).toHaveValue('');
      expect(reporteSimulado).not.toHaveBeenCalled();
    });

    it('borrar una fecha pide fechas válidas, no consulta y no vuelve a la fecha inicial', async function () {
      const enrutador = abrir('/reportes/facturacion?desde=2026-11-01&hasta=2026-11-18');
      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenCalledTimes(1);
      });

      fireEvent.change(campo('Hasta'), { target: { value: '' } });

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_INCOMPLETO);
      expect(campo('Hasta')).toHaveValue('');
      expect(busqueda(enrutador)).toEqual({ desde: '2026-11-01', hasta: '' });
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();
      expect(reporteSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('rango invertido', function () {
    it('desde la URL muestra el error, marca los campos y no consulta', async function () {
      abrir('/reportes/facturacion?desde=2026-11-20&hasta=2026-11-10');

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent(MENSAJE_INVERTIDO);
      for (const nombre of ['Desde', 'Hasta'] as const) {
        expect(campo(nombre)).toHaveAttribute('aria-invalid', 'true');
        expect(campo(nombre)).toHaveAccessibleDescription(MENSAJE_INVERTIDO);
      }
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(reporteSimulado).not.toHaveBeenCalled();
    });

    it('al invertirlo desde los filtros oculta el informe y al corregirlo vuelve a consultar', async function () {
      abrir('/reportes/facturacion?desde=2026-11-01&hasta=2026-11-18');
      expect(await screen.findByRole('table', { name: 'Subtotales por día' })).toBeInTheDocument();

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-19' } });

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_INVERTIDO);
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();
      expect(reporteSimulado).toHaveBeenCalledTimes(1);

      fireEvent.change(campo('Hasta'), { target: { value: '2026-11-19' } });

      await waitFor(function () {
        expect(reporteSimulado).toHaveBeenLastCalledWith({
          desde: '2026-11-19',
          hasta: '2026-11-19',
        });
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(campo('Desde')).not.toHaveAttribute('aria-invalid');
    });
  });

  describe('contenido', function () {
    it('muestra la cantidad de facturas y el total facturado', async function () {
      abrir();

      const resumen = await screen.findByLabelText('Resumen del período');
      expect(normalizar(resumen.textContent)).toBe(
        normalizar(`Total facturado${formatearPesos(350000.3)}Facturas5`),
      );
    });

    it('lista los subtotales diarios en el orden recibido con día de Bogotá, facturas y total', async function () {
      abrir();

      const tabla = await screen.findByRole('table', { name: 'Subtotales por día' });
      const encabezados = within(tabla)
        .getAllByRole('columnheader')
        .map(function (celda) {
          return celda.textContent;
        });
      expect(encabezados).toEqual(['Día', 'Facturas', 'Total']);
      const filas = within(tabla).getAllByRole('row').slice(1);
      expect(
        filas.map(function (fila) {
          return [within(fila).getByRole('rowheader'), ...within(fila).getAllByRole('cell')].map(
            function (celda) {
              return normalizar(celda.textContent);
            },
          );
        }),
      ).toEqual([
        [
          normalizar(DIA_BOGOTA.format(new Date('2026-11-15T17:00:00.000Z'))),
          '3',
          normalizar(formatearPesos(300000.1)),
        ],
        [
          normalizar(DIA_BOGOTA.format(new Date('2026-11-01T17:00:00.000Z'))),
          '2',
          normalizar(formatearPesos(50000.2)),
        ],
      ]);
      expect(within(filas[1]).getByRole('rowheader').querySelector('time')).toHaveAttribute(
        'dateTime',
        '2026-11-01',
      );
    });

    it('no muestra utilidad, costos ni datos de clientes', async function () {
      abrir();

      await screen.findByRole('table', { name: 'Subtotales por día' });
      expect(screen.getByRole('main').textContent).not.toMatch(/utilidad|costo|ganancia|cliente/i);
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      reporteSimulado.mockReturnValue(new Promise(function () {}));
      abrir();

      expect(await screen.findByRole('status')).toHaveTextContent('Cargando facturación…');
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();
      expect(screen.queryByText('No hay facturas en este período')).not.toBeInTheDocument();
    });

    it('si falla muestra el error y Reintentar vuelve a consultar el mismo rango', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      reporteSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el reporte']))
        .mockResolvedValueOnce(crearReporte());
      abrir('/reportes/facturacion?desde=2026-11-01&hasta=2026-11-18');

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el reporte');
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('table', { name: 'Subtotales por día' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(reporteSimulado).toHaveBeenCalledTimes(2);
      expect(reporteSimulado).toHaveBeenLastCalledWith({
        desde: '2026-11-01',
        hasta: '2026-11-18',
      });
    });

    it('un período sin facturas muestra el estado vacío sin resumen ni tabla', async function () {
      reporteSimulado.mockResolvedValue(crearReporte({ cantidad: 0, total: 0, dias: [] }));
      abrir();

      expect(await screen.findByText('No hay facturas en este período')).toBeInTheDocument();
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Resumen del período')).not.toBeInTheDocument();
    });
  });

  describe('permisos', function () {
    it.each([
      ['el desarrollador', DESARROLLADOR],
      ['una encargada con reportes.ver concedido', ENCARGADA_CON_REPORTES],
    ])('%s ve el informe', async function (_caso, usuario) {
      abrir('/reportes/facturacion', usuario);

      expect(await screen.findByRole('table', { name: 'Subtotales por día' })).toBeInTheDocument();
    });

    it.each([
      ['un empacador', EMPACADOR],
      ['un dueño sin reportes.ver', DUENO_SIN_REPORTES],
    ])('%s ve Sin permiso y no consulta', async function (_caso, usuario) {
      abrir('/reportes/facturacion', usuario);

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(reporteSimulado).not.toHaveBeenCalled();
    });
  });
});
