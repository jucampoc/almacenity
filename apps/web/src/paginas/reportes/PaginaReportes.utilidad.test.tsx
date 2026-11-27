import type { ReporteUtilidad, ReporteVentas } from '@almacenity/tipos';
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

const ventasSimulado = vi.mocked(obtenerReporteVentas);
const utilidadSimulado = vi.mocked(obtenerReporteUtilidad);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RANGO_INICIAL = { desde: '2026-11-01', hasta: '2026-11-18' };
const DIA_BOGOTA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: 'America/Bogota',
});

const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DESARROLLADOR: UsuarioDePrueba = {
  id: 9,
  nombre: 'Desarrollador',
  rolPredeterminado: 'desarrollador',
};
const DUENO_SIN_COSTOS: UsuarioDePrueba = {
  ...DUENO,
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
    return permiso !== 'costos.ver';
  }),
};
const ENCARGADA_CON_REPORTES: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada',
  rolPredeterminado: 'encargada',
  permisos: [...PERMISOS_ROL_PREDETERMINADO.encargada, 'reportes.ver'],
};
const EMPACADOR_CON_REPORTES: UsuarioDePrueba = {
  id: 3,
  nombre: 'Empacador',
  rolPredeterminado: 'empacador',
  permisos: [...PERMISOS_ROL_PREDETERMINADO.empacador, 'reportes.ver'],
};

function crearVentas(cambios: Partial<ReporteVentas> = {}): ReporteVentas {
  return {
    ...RANGO_INICIAL,
    cantidad: 2,
    total: 150000,
    dias: [{ fecha: '2026-11-02', cantidad: 2, total: 150000 }],
    ...cambios,
  };
}

function crearUtilidad(cambios: Partial<ReporteUtilidad> = {}): ReporteUtilidad {
  return {
    ...RANGO_INICIAL,
    ventasBrutas: 150000.3,
    creditosAprobados: 20000.1,
    ventasNetas: 130000.2,
    costoVendido: 90000.05,
    utilidadBruta: 40000.15,
    margen: 0.3077,
    lineasSinCosto: 0,
    dias: [
      {
        fecha: '2026-11-15',
        ventasBrutas: 0,
        creditosAprobados: 20000.1,
        ventasNetas: -20000.1,
        costoVendido: 0,
        utilidadBruta: -20000.1,
      },
      {
        fecha: '2026-11-02',
        ventasBrutas: 150000.3,
        creditosAprobados: 0,
        ventasNetas: 150000.3,
        costoVendido: 90000.05,
        utilidadBruta: 60000.25,
      },
    ],
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function pesos(valor: number): string {
  return normalizar(formatearPesos(valor));
}

function region(nombre: 'Utilidad bruta' | 'Facturación por período') {
  return screen.getByRole('region', { name: nombre });
}

function cifras(contenedor: HTMLElement) {
  const terminos = within(contenedor).getAllByRole('term');
  const definiciones = within(contenedor).getAllByRole('definition');
  return Object.fromEntries(
    terminos.map(function (termino, indice) {
      const etiqueta = normalizar(termino.textContent);
      const valor = normalizar(definiciones[indice].textContent);
      return [etiqueta, etiqueta === 'Margen' ? valor.replace(/\s/g, '') : valor];
    }),
  );
}

function resumenUtilidad() {
  return screen.findByLabelText('Resumen de utilidad');
}

function abrir(usuario: UsuarioDePrueba = DUENO, ruta = '/reportes/facturacion') {
  return renderizarComo(usuario, ruta);
}

describe('PaginaReportes: utilidad bruta', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    ventasSimulado.mockReset();
    utilidadSimulado.mockReset();
    ventasSimulado.mockResolvedValue(crearVentas());
    utilidadSimulado.mockResolvedValue(crearUtilidad());
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('permisos', function () {
    it.each([
      ['el dueño', DUENO],
      ['el desarrollador', DESARROLLADOR],
      ['una encargada con reportes.ver concedido', ENCARGADA_CON_REPORTES],
    ])('%s con costos.ver ve ambos informes bajo un solo título', async function (_caso, usuario) {
      abrir(usuario);

      expect(await resumenUtilidad()).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(
        screen.getAllByRole('heading', { level: 2 }).map(function (titulo) {
          return titulo.textContent;
        }),
      ).toEqual(['Facturación por período', 'Utilidad bruta']);
      expect(utilidadSimulado).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['un dueño sin costos.ver', DUENO_SIN_COSTOS],
      ['un empacador con reportes.ver pero sin costos.ver', EMPACADOR_CON_REPORTES],
    ])('%s ve la facturación, no ve la utilidad y no la consulta', async function (_caso, usuario) {
      abrir(usuario);

      expect(
        await within(region('Facturación por período')).findByRole('table', {
          name: 'Subtotales por día',
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Utilidad bruta' })).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/utilidad|costo|margen/i);
      expect(utilidadSimulado).not.toHaveBeenCalled();
    });
  });

  describe('fechas compartidas', function () {
    it('al abrir ambos informes consultan el mismo rango inicial', async function () {
      abrir();

      await waitFor(function () {
        expect(utilidadSimulado).toHaveBeenCalledWith(RANGO_INICIAL);
      });
      expect(ventasSimulado).toHaveBeenCalledWith(RANGO_INICIAL);
    });

    it('usan el rango de la URL y ambos se actualizan al cambiar las fechas', async function () {
      abrir(DUENO, '/reportes/facturacion?desde=2026-10-05&hasta=2026-10-20');
      await waitFor(function () {
        expect(utilidadSimulado).toHaveBeenCalledWith({ desde: '2026-10-05', hasta: '2026-10-20' });
      });
      expect(ventasSimulado).toHaveBeenCalledWith({ desde: '2026-10-05', hasta: '2026-10-20' });

      fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-31' } });

      await waitFor(function () {
        expect(utilidadSimulado).toHaveBeenLastCalledWith({
          desde: '2026-10-05',
          hasta: '2026-10-31',
        });
      });
      expect(ventasSimulado).toHaveBeenLastCalledWith({ desde: '2026-10-05', hasta: '2026-10-31' });
      expect(utilidadSimulado).toHaveBeenCalledTimes(2);
      expect(ventasSimulado).toHaveBeenCalledTimes(2);
    });

    it('con el rango invertido no consulta ninguno de los dos informes', async function () {
      abrir(DUENO, '/reportes/facturacion?desde=2026-11-20&hasta=2026-11-10');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'La fecha desde no puede ser posterior a la fecha hasta',
      );
      expect(region('Utilidad bruta')).toBeInTheDocument();
      expect(within(region('Utilidad bruta')).queryByRole('status')).not.toBeInTheDocument();
      expect(within(region('Utilidad bruta')).queryByRole('table')).not.toBeInTheDocument();
      expect(utilidadSimulado).not.toHaveBeenCalled();
      expect(ventasSimulado).not.toHaveBeenCalled();
    });
  });

  describe('contenido', function () {
    it('muestra las seis cifras tal como llegan de la api, sin recalcularlas', async function () {
      utilidadSimulado.mockResolvedValue(
        crearUtilidad({ ventasNetas: 1, costoVendido: 2, utilidadBruta: 3 }),
      );
      abrir();

      expect(cifras(await resumenUtilidad())).toEqual({
        'Ventas brutas': pesos(150000.3),
        Devoluciones: pesos(20000.1),
        'Ventas netas': pesos(1),
        'Costo vendido': pesos(2),
        'Utilidad bruta': pesos(3),
        Margen: '30,77%',
      });
    });

    it.each([
      [0.6667, '66,67%'],
      [0, '0,00%'],
      [-0.25, '-25,00%'],
      [1, '100,00%'],
      [null, 'No calculable'],
    ])('presenta el margen %s como %s', async function (margen, texto) {
      utilidadSimulado.mockResolvedValue(crearUtilidad({ margen }));
      abrir();

      expect(cifras(await resumenUtilidad()).Margen.replace(/\s/g, '')).toBe(
        texto.replace(/\s/g, ''),
      );
    });

    it('lista la utilidad diaria en el orden recibido con sus cinco cifras', async function () {
      abrir();

      await resumenUtilidad();
      const tabla = within(region('Utilidad bruta')).getByRole('table', {
        name: 'Utilidad por día',
      });
      expect(
        within(tabla)
          .getAllByRole('columnheader')
          .map(function (celda) {
            return celda.textContent;
          }),
      ).toEqual([
        'Día',
        'Ventas brutas',
        'Devoluciones',
        'Ventas netas',
        'Costo vendido',
        'Utilidad',
      ]);
      expect(
        within(tabla)
          .getAllByRole('row')
          .slice(1)
          .map(function (fila) {
            return [within(fila).getByRole('rowheader'), ...within(fila).getAllByRole('cell')].map(
              function (celda) {
                return normalizar(celda.textContent);
              },
            );
          }),
      ).toEqual([
        [
          normalizar(DIA_BOGOTA.format(new Date('2026-11-15T17:00:00.000Z'))),
          pesos(0),
          pesos(20000.1),
          pesos(-20000.1),
          pesos(0),
          pesos(-20000.1),
        ],
        [
          normalizar(DIA_BOGOTA.format(new Date('2026-11-02T17:00:00.000Z'))),
          pesos(150000.3),
          pesos(0),
          pesos(150000.3),
          pesos(90000.05),
          pesos(60000.25),
        ],
      ]);
    });

    it('el informe de facturación no muestra costos, utilidad ni margen', async function () {
      abrir();

      await resumenUtilidad();
      const facturacion = region('Facturación por período');
      expect(
        await within(facturacion).findByRole('table', { name: 'Subtotales por día' }),
      ).toBeInTheDocument();
      expect(facturacion.textContent).not.toMatch(/costo|utilidad|margen|devoluci/i);
    });
  });

  describe('costo cero', function () {
    it.each([
      [3, '3 líneas vendidas tienen costo unitario $ 0; la utilidad puede estar sobrestimada.'],
      [1, '1 línea vendida tiene costo unitario $ 0; la utilidad puede estar sobrestimada.'],
    ])('con %s líneas sin costo muestra la advertencia', async function (lineasSinCosto, texto) {
      utilidadSimulado.mockResolvedValue(crearUtilidad({ lineasSinCosto }));
      abrir();

      await resumenUtilidad();
      expect(within(region('Utilidad bruta')).getByRole('note')).toHaveTextContent(texto);
    });

    it('sin líneas sin costo no muestra la advertencia', async function () {
      abrir();

      await resumenUtilidad();
      expect(within(region('Utilidad bruta')).queryByRole('note')).not.toBeInTheDocument();
    });
  });

  describe('estados independientes', function () {
    it('muestra la carga de la utilidad sin bloquear la facturación', async function () {
      utilidadSimulado.mockReturnValue(new Promise(function () {}));
      abrir();

      expect(
        await within(region('Facturación por período')).findByRole('table', {
          name: 'Subtotales por día',
        }),
      ).toBeInTheDocument();
      expect(within(region('Utilidad bruta')).getByRole('status')).toHaveTextContent(
        'Cargando utilidad…',
      );
    });

    it('un error en la utilidad no oculta la facturación y Reintentar solo consulta la utilidad', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      utilidadSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la utilidad']))
        .mockResolvedValueOnce(crearUtilidad());
      abrir();

      const alerta = await within(region('Utilidad bruta')).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la utilidad');
      expect(
        await within(region('Facturación por período')).findByRole('table', {
          name: 'Subtotales por día',
        }),
      ).toBeInTheDocument();
      expect(
        within(region('Facturación por período')).queryByRole('alert'),
      ).not.toBeInTheDocument();

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await resumenUtilidad()).toBeInTheDocument();
      expect(utilidadSimulado).toHaveBeenCalledTimes(2);
      expect(ventasSimulado).toHaveBeenCalledTimes(1);
    });

    it('un error en la facturación no oculta la utilidad y Reintentar solo consulta la facturación', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      ventasSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la facturación']))
        .mockResolvedValueOnce(crearVentas());
      abrir();

      const alerta = await within(region('Facturación por período')).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la facturación');
      expect(await resumenUtilidad()).toBeInTheDocument();
      expect(within(region('Utilidad bruta')).queryByRole('alert')).not.toBeInTheDocument();

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(
        await within(region('Facturación por período')).findByRole('table', {
          name: 'Subtotales por día',
        }),
      ).toBeInTheDocument();
      expect(ventasSimulado).toHaveBeenCalledTimes(2);
      expect(utilidadSimulado).toHaveBeenCalledTimes(1);
    });

    it('cada informe muestra su propio estado vacío', async function () {
      ventasSimulado.mockResolvedValue(crearVentas({ cantidad: 0, total: 0, dias: [] }));
      abrir();

      expect(
        await within(region('Facturación por período')).findByText(
          'No hay facturas en este período',
        ),
      ).toBeInTheDocument();
      expect(await resumenUtilidad()).toBeInTheDocument();
      expect(
        within(region('Utilidad bruta')).queryByText(
          'No hay entregas ni devoluciones en este período',
        ),
      ).not.toBeInTheDocument();
    });

    it('la utilidad sin días muestra su vacío aunque la facturación tenga datos', async function () {
      utilidadSimulado.mockResolvedValue(
        crearUtilidad({
          ventasBrutas: 0,
          creditosAprobados: 0,
          ventasNetas: 0,
          costoVendido: 0,
          utilidadBruta: 0,
          margen: null,
          dias: [],
        }),
      );
      abrir();

      expect(
        await within(region('Utilidad bruta')).findByText(
          'No hay entregas ni devoluciones en este período',
        ),
      ).toBeInTheDocument();
      expect(within(region('Utilidad bruta')).queryByRole('table')).not.toBeInTheDocument();
      expect(
        await within(region('Facturación por período')).findByRole('table', {
          name: 'Subtotales por día',
        }),
      ).toBeInTheDocument();
    });
  });
});
