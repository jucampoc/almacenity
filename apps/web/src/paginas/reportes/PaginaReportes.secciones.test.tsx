import type {
  ProductoEntregado,
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
} from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { obtenerEstado } from '../../pruebas/consultas';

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
const productosSimulado = vi.mocked(obtenerReporteProductos);
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const RANGO = { desde: '2026-11-01', hasta: '2026-11-18' };

const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DUENO_SIN_COSTOS: UsuarioDePrueba = {
  ...DUENO,
  permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
    return permiso !== 'costos.ver';
  }),
};

function crearVentas(cambios: Partial<ReporteVentas> = {}): ReporteVentas {
  return {
    ...RANGO,
    cantidad: 7,
    total: 350000.5,
    dias: [
      { fecha: '2026-11-03', cantidad: 3, total: 100000.25 },
      { fecha: '2026-11-10', cantidad: 4, total: 250000.25 },
    ],
    ...cambios,
  };
}

function crearUtilidad(cambios: Partial<ReporteUtilidad> = {}): ReporteUtilidad {
  return {
    ...RANGO,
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
    ...cambios,
  };
}

function crearFila(posicion: number, cambios: Partial<ProductoEntregado> = {}): ProductoEntregado {
  return {
    posicion,
    producto: { codigo: `P-${posicion}`, nombre: `Producto ${posicion}` },
    variante: { codigo: null, nombre: `Variante ${posicion}` },
    unidadesEntregadas: 100 - posicion,
    ventasBrutas: 1000 * posicion + 0.5,
    ...cambios,
  };
}

function crearProductos(cambios: Partial<ReporteProductos> = {}): ReporteProductos {
  const productos = [
    crearFila(1, {
      producto: { codigo: 'CAM-1', nombre: 'Camiseta' },
      variante: { codigo: 'CAM-1-R', nombre: 'Roja' },
      unidadesEntregadas: 12,
      ventasBrutas: 240000.5,
    }),
    crearFila(2, {
      producto: { codigo: 'ESC-1', nombre: 'Escoba' },
      variante: null,
      unidadesEntregadas: 1,
      ventasBrutas: 8000,
    }),
  ];
  return { ...RANGO, limite: 20, total: productos.length, productos, ...cambios };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function pesos(valor: number): string {
  return normalizar(formatearPesos(valor));
}

function nav() {
  return screen.getByRole('navigation', { name: 'Secciones de reportes' });
}

function busqueda(enrutador: ReturnType<typeof renderizarComo>) {
  return Object.fromEntries(new URLSearchParams(enrutador.state.location.search));
}

function tarjeta(etiqueta: string) {
  return screen.getByText(etiqueta, { selector: 'dt, dt span' }).closest('dl') as HTMLElement;
}

function panel(nombre: string) {
  return screen.getByRole('region', { name: nombre });
}

describe('PaginaReportes: secciones y resumen visual', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    ventasSimulado.mockReset();
    utilidadSimulado.mockReset();
    productosSimulado.mockReset();
    ventasSimulado.mockResolvedValue(crearVentas());
    utilidadSimulado.mockResolvedValue(crearUtilidad());
    productosSimulado.mockResolvedValue(crearProductos());
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('navegación', function () {
    it('/reportes abre el Resumen con la navegación interna y un solo título principal', async function () {
      renderizarComo(DUENO, '/reportes');

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Resumen del período' }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      const enlaces = within(nav()).getAllByRole('link');
      expect(
        enlaces.map(function (enlace) {
          return enlace.textContent;
        }),
      ).toEqual(['Resumen', 'Facturación', 'Productos']);
      expect(within(nav()).getByRole('link', { name: 'Resumen' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      for (const enlace of enlaces) {
        expect(enlace).toHaveClass('min-h-control');
      }
    });

    it('los enlaces conservan desde y hasta y cambian de sección', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const enrutador = renderizarComo(DUENO, '/reportes?desde=2026-10-05&hasta=2026-10-20');
      await screen.findByRole('heading', { level: 2, name: 'Resumen del período' });

      for (const nombre of ['Resumen', 'Facturación', 'Productos']) {
        expect(within(nav()).getByRole('link', { name: nombre })).toHaveAttribute(
          'href',
          expect.stringContaining('?desde=2026-10-05&hasta=2026-10-20'),
        );
      }

      await usuario.click(within(nav()).getByRole('link', { name: 'Facturación' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Facturación por período' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/reportes/facturacion');
      expect(busqueda(enrutador)).toEqual({ desde: '2026-10-05', hasta: '2026-10-20' });
      expect(within(nav()).getByRole('link', { name: 'Facturación' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(within(nav()).getByRole('link', { name: 'Resumen' })).not.toHaveAttribute(
        'aria-current',
      );

      await usuario.click(within(nav()).getByRole('link', { name: 'Productos' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Productos más entregados' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/reportes/productos');
      expect(busqueda(enrutador)).toEqual({ desde: '2026-10-05', hasta: '2026-10-20' });
      expect(productosSimulado).toHaveBeenLastCalledWith({
        desde: '2026-10-05',
        hasta: '2026-10-20',
      });
    });

    it('el Resumen no muestra las tablas completas, que quedan en sus secciones', async function () {
      renderizarComo(DUENO, '/reportes');

      await screen.findByRole('figure', { name: 'Productos más entregados' });
      expect(screen.queryByRole('table', { name: 'Subtotales por día' })).not.toBeInTheDocument();
      expect(screen.queryByRole('table', { name: 'Utilidad por día' })).not.toBeInTheDocument();
      expect(screen.queryByRole('table', { name: 'Ranking de productos' })).not.toBeInTheDocument();
    });

    it('un usuario sin reportes.ver no entra a ninguna sección ni consulta', async function () {
      const sinReportes: UsuarioDePrueba = {
        ...DUENO,
        permisos: PERMISOS_ROL_PREDETERMINADO.dueno.filter(function (permiso) {
          return permiso !== 'reportes.ver';
        }),
      };
      renderizarComo(sinReportes, '/reportes/productos');

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(productosSimulado).not.toHaveBeenCalled();
      expect(ventasSimulado).not.toHaveBeenCalled();
    });
  });

  describe('fechas compartidas', function () {
    it('el Resumen consulta los tres informes con el mismo rango y los actualiza juntos', async function () {
      renderizarComo(DUENO, '/reportes');
      await waitFor(function () {
        expect(productosSimulado).toHaveBeenCalledWith(RANGO);
      });
      expect(ventasSimulado).toHaveBeenCalledWith(RANGO);
      expect(utilidadSimulado).toHaveBeenCalledWith(RANGO);

      fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-05' } });

      const nuevo = { desde: '2026-11-05', hasta: '2026-11-18' };
      await waitFor(function () {
        expect(productosSimulado).toHaveBeenLastCalledWith(nuevo);
      });
      expect(ventasSimulado).toHaveBeenLastCalledWith(nuevo);
      expect(utilidadSimulado).toHaveBeenLastCalledWith(nuevo);
      expect(ventasSimulado).toHaveBeenCalledTimes(2);
    });

    it('con el rango invertido no consulta ningún informe del Resumen', async function () {
      renderizarComo(DUENO, '/reportes?desde=2026-11-20&hasta=2026-11-10');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'La fecha desde no puede ser posterior a la fecha hasta',
      );
      expect(screen.queryByRole('figure')).not.toBeInTheDocument();
      expect(ventasSimulado).not.toHaveBeenCalled();
      expect(utilidadSimulado).not.toHaveBeenCalled();
      expect(productosSimulado).not.toHaveBeenCalled();
    });
  });

  describe('permisos de costos', function () {
    it('con costos.ver muestra facturación, utilidad bruta y margen como tarjetas destacadas', async function () {
      renderizarComo(DUENO, '/reportes');

      await screen.findByText('Margen', { selector: 'dt, dt span' });
      expect(normalizar(tarjeta('Facturación').textContent)).toBe(
        `Facturación${pesos(350000.5)}7 facturas`,
      );
      expect(normalizar(tarjeta('Utilidad bruta').textContent)).toBe(
        `Utilidad bruta${pesos(90000)}Ventas netas ${pesos(290000)}`,
      );
      expect(normalizar(tarjeta('Margen').textContent).replace(/\s/g, '')).toBe(
        'Margen31,03%Utilidadbrutasobreventasnetas',
      );
      expect(screen.getByRole('figure', { name: 'Ventas, costo y utilidad' })).toBeInTheDocument();
    });

    it('sin costos.ver no consulta ni muestra utilidad, margen ni costos', async function () {
      renderizarComo(DUENO_SIN_COSTOS, '/reportes');

      expect(
        await screen.findByRole('figure', { name: 'Productos más entregados' }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('figure', { name: 'Facturación por día' }),
      ).toBeInTheDocument();
      expect(tarjeta('Facturación')).toBeInTheDocument();
      expect(utilidadSimulado).not.toHaveBeenCalled();
      expect(document.body.textContent).not.toMatch(/utilidad|margen|costo/i);
    });

    it('sin costos.ver la sección Facturación tampoco consulta la utilidad', async function () {
      renderizarComo(DUENO_SIN_COSTOS, '/reportes/facturacion');

      expect(await screen.findByRole('table', { name: 'Subtotales por día' })).toBeInTheDocument();
      expect(utilidadSimulado).not.toHaveBeenCalled();
    });
  });

  describe('cifras sin recalcular', function () {
    it('la composición muestra los valores tal como llegan y rotula la pérdida', async function () {
      utilidadSimulado.mockResolvedValue(
        crearUtilidad({
          ventasBrutas: 11,
          creditosAprobados: 22,
          costoVendido: 33,
          utilidadBruta: -44,
          ventasNetas: 55,
          margen: null,
        }),
      );
      renderizarComo(DUENO, '/reportes');

      const figura = await screen.findByRole('figure', { name: 'Ventas, costo y utilidad' });
      expect(
        within(within(figura).getByRole('list', { name: 'Ventas, costo y utilidad' }))
          .getAllByRole('listitem')
          .map(function (item) {
            return normalizar(item.getAttribute('aria-label'));
          }),
      ).toEqual([
        `Ventas brutas: ${pesos(11)}`,
        `Devoluciones: ${pesos(22)}`,
        `Costo vendido: ${pesos(33)}`,
        `Utilidad bruta (pérdida): ${pesos(-44)}`,
      ]);
      expect(within(figura).getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Pérdida');
      expect(normalizar(tarjeta('Margen').textContent)).toContain('No calculable');
      expect(normalizar(tarjeta('Utilidad bruta').textContent)).toContain(
        `Ventas netas ${pesos(55)}`,
      );
    });

    it('la facturación diaria del Resumen lista cada día con su total en el orden recibido', async function () {
      ventasSimulado.mockResolvedValue(
        crearVentas({
          dias: [
            { fecha: '2026-11-10', cantidad: 1, total: 5 },
            { fecha: '2026-11-03', cantidad: 1, total: 7.5 },
          ],
        }),
      );
      renderizarComo(DUENO, '/reportes');

      const figura = await screen.findByRole('figure', { name: 'Facturación por día' });
      const filas = within(within(figura).getByRole('table')).getAllByRole('row').slice(1);
      expect(
        filas.map(function (fila) {
          return normalizar(within(fila).getByRole('cell').textContent);
        }),
      ).toEqual([pesos(5), pesos(7.5)]);
      expect(figura).toHaveTextContent('Pesos (COP) facturados cada día');
    });
  });

  describe('gráficas con datos y vacíos', function () {
    it('el Resumen muestra los cinco primeros productos con unidades y el enlace al ranking', async function () {
      productosSimulado.mockResolvedValue(
        crearProductos({
          total: 8,
          productos: Array.from({ length: 8 }, function (_valor, indice) {
            return crearFila(indice + 1);
          }),
        }),
      );
      renderizarComo(DUENO, '/reportes?desde=2026-11-01&hasta=2026-11-18');

      const figura = await screen.findByRole('figure', { name: 'Productos más entregados' });
      const barras = within(
        within(figura).getByRole('list', { name: 'Productos más entregados' }),
      ).getAllByRole('listitem');
      expect(barras).toHaveLength(5);
      expect(barras[0]).toHaveAccessibleName('Producto 1, Variante 1: 99 unidades');
      expect(within(figura).getByRole('link', { name: 'Ver el ranking completo' })).toHaveAttribute(
        'href',
        '/reportes/productos?desde=2026-11-01&hasta=2026-11-18',
      );
    });

    it('cada gráfica vacía muestra su propio mensaje y las tarjetas siguen visibles', async function () {
      ventasSimulado.mockResolvedValue(crearVentas({ cantidad: 0, total: 0, dias: [] }));
      utilidadSimulado.mockResolvedValue(crearUtilidad({ dias: [] }));
      productosSimulado.mockResolvedValue(crearProductos({ total: 0, productos: [] }));
      renderizarComo(DUENO, '/reportes');

      expect(
        await within(await screen.findByRole('region', { name: 'Facturación por día' })).findByText(
          'No hay facturas en este período',
        ),
      ).toBeInTheDocument();
      expect(
        await within(
          await screen.findByRole('region', { name: 'Ventas, costo y utilidad' }),
        ).findByText('No hay entregas ni devoluciones en este período'),
      ).toBeInTheDocument();
      expect(
        await within(
          await screen.findByRole('region', { name: 'Productos más entregados' }),
        ).findByText('No hay productos entregados en este período'),
      ).toBeInTheDocument();
      expect(normalizar(tarjeta('Facturación').textContent)).toBe(
        `Facturación${pesos(0)}0 facturas`,
      );
      expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    });
  });

  describe('estados independientes', function () {
    it('un error del ranking no oculta facturación ni utilidad y Reintentar solo consulta productos', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      productosSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el ranking']))
        .mockResolvedValueOnce(crearProductos());
      renderizarComo(DUENO, '/reportes');

      const alerta = await within(
        await screen.findByRole('region', { name: 'Productos más entregados' }),
      ).findByRole('alert');
      expect(alerta).toHaveTextContent('Falló el ranking');
      expect(
        await screen.findByRole('figure', { name: 'Facturación por día' }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('figure', { name: 'Ventas, costo y utilidad' }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(
        await screen.findByRole('figure', { name: 'Productos más entregados' }),
      ).toBeInTheDocument();
      expect(productosSimulado).toHaveBeenCalledTimes(2);
      expect(ventasSimulado).toHaveBeenCalledTimes(1);
      expect(utilidadSimulado).toHaveBeenCalledTimes(1);
    });

    it('un error de utilidad aparece una vez en su panel sin ocultar la facturación ni el ranking', async function () {
      utilidadSimulado.mockRejectedValue(new ErrorApi(500, ['Falló la utilidad']));
      renderizarComo(DUENO, '/reportes');

      expect(await within(panel('Utilidad bruta y margen')).findByRole('alert')).toHaveTextContent(
        'Falló la utilidad',
      );
      expect(panel('Utilidad bruta y margen')).toHaveClass('sm:col-span-2');
      expect(
        await screen.findByRole('figure', { name: 'Productos más entregados' }),
      ).toBeInTheDocument();
      expect(tarjeta('Facturación')).toBeInTheDocument();
    });

    it('mientras carga la facturación, el ranking ya puede mostrarse', async function () {
      ventasSimulado.mockReturnValue(new Promise(function () {}));
      renderizarComo(DUENO, '/reportes');

      expect(
        await screen.findByRole('figure', { name: 'Productos más entregados' }),
      ).toBeInTheDocument();
      expect(obtenerEstado(panel('Facturación'))).toHaveTextContent('Cargando facturación…');
      expect(obtenerEstado(panel('Facturación por día'))).toBeInTheDocument();
    });
  });

  describe('estructura responsive', function () {
    it('las tarjetas se apilan en el celular y forman tres columnas desde pantallas pequeñas', async function () {
      renderizarComo(DUENO, '/reportes');

      await screen.findByText('Margen', { selector: 'dt, dt span' });
      const rejilla = tarjeta('Facturación').parentElement as HTMLElement;
      expect(rejilla).toHaveClass('grid', 'grid-cols-1', 'sm:grid-cols-3');
      expect(tarjeta('Facturación')).toHaveClass('border-primario');
      expect(tarjeta('Utilidad bruta')).toHaveClass('border-exito');
      const graficas = screen.getByRole('figure', { name: 'Facturación por día' })
        .parentElement as HTMLElement;
      expect(graficas).toHaveClass('grid-cols-1', 'lg:grid-cols-2');
    });

    it('con costos.ver el ranking ocupa todo el ancho bajo las dos gráficas en lugar de dejar media fila vacía', async function () {
      renderizarComo(DUENO, '/reportes');

      const productos = await screen.findByRole('figure', { name: 'Productos más entregados' });
      await screen.findByRole('figure', { name: 'Ventas, costo y utilidad' });
      const rejilla = screen.getByRole('figure', { name: 'Facturación por día' })
        .parentElement as HTMLElement;
      const contenedor = productos.parentElement as HTMLElement;
      expect(contenedor.parentElement).toBe(rejilla);
      expect(contenedor).toHaveClass('grid', 'min-w-0', 'lg:col-span-2');
      expect(rejilla.children).toHaveLength(3);
    });

    it('sin costos.ver el ranking comparte la fila con la facturación diaria', async function () {
      renderizarComo(DUENO_SIN_COSTOS, '/reportes');

      const productos = await screen.findByRole('figure', { name: 'Productos más entregados' });
      const rejilla = (await screen.findByRole('figure', { name: 'Facturación por día' }))
        .parentElement as HTMLElement;
      const contenedor = productos.parentElement as HTMLElement;
      expect(contenedor.parentElement).toBe(rejilla);
      expect(contenedor).not.toHaveClass('lg:col-span-2');
      expect(rejilla.children).toHaveLength(2);
    });

    it('el error del ranking ocupa el mismo ancho que tendría la gráfica', async function () {
      productosSimulado.mockRejectedValue(new ErrorApi(500, ['Falló el ranking']));
      renderizarComo(DUENO, '/reportes');

      const panelProductos = await screen.findByRole('region', {
        name: 'Productos más entregados',
      });
      await within(panelProductos).findByRole('alert');
      expect(panelProductos.parentElement).toHaveClass('lg:col-span-2');
    });

    it('la navegación interna se desplaza horizontalmente sin desbordar la página', async function () {
      renderizarComo(DUENO, '/reportes');

      await screen.findByRole('heading', { level: 2, name: 'Resumen del período' });
      expect(within(nav()).getByRole('list')).toHaveClass('overflow-x-auto');
    });

    it('las pestañas no usan márgenes negativos que desborden verticalmente la lista desplazable', async function () {
      renderizarComo(DUENO, '/reportes');

      await screen.findByRole('heading', { level: 2, name: 'Resumen del período' });
      const lista = within(nav()).getByRole('list');
      expect(lista).not.toHaveClass('border-b');
      for (const elemento of [
        ...lista.querySelectorAll('li'),
        ...within(lista).getAllByRole('link'),
      ]) {
        expect(
          [...elemento.classList].filter(function (clase) {
            return /^-m[trblxy]?-/.test(clase);
          }),
        ).toEqual([]);
      }
    });
  });

  describe('sección Productos', function () {
    it('muestra la gráfica de los diez primeros y el ranking completo identificando los productos sin variante', async function () {
      const filas = Array.from({ length: 12 }, function (_valor, indice) {
        return crearFila(indice + 1);
      });
      filas[1] = crearFila(2, { producto: { codigo: 'ESC-1', nombre: 'Escoba' }, variante: null });
      productosSimulado.mockResolvedValue(crearProductos({ total: 30, productos: filas }));
      renderizarComo(DUENO, '/reportes/productos');

      const tabla = await screen.findByRole('table', { name: 'Ranking de productos' });
      expect(
        within(tabla)
          .getAllByRole('columnheader')
          .map(function (celda) {
            return celda.textContent;
          }),
      ).toEqual(['#', 'Producto', 'Variante', 'Unidades entregadas', 'Ventas brutas']);
      const cuerpo = within(tabla).getAllByRole('row').slice(1);
      expect(cuerpo).toHaveLength(12);
      expect(
        [within(cuerpo[1]).getByRole('rowheader'), ...within(cuerpo[1]).getAllByRole('cell')].map(
          function (celda) {
            return normalizar(celda.textContent);
          },
        ),
      ).toEqual(['EscobaESC-1', '2', 'Sin variante', '98 unidades', pesos(2000.5)]);
      const figura = screen.getByRole('figure', {
        name: 'Los 10 con más unidades entregadas',
      });
      expect(
        within(
          within(figura).getByRole('list', { name: 'Los 10 con más unidades entregadas' }),
        ).getAllByRole('listitem'),
      ).toHaveLength(10);
      expect(
        within(figura).getByRole('listitem', { name: 'Escoba, Sin variante: 98 unidades' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Se muestran los 12 productos y variantes/)).toHaveTextContent(
        'Se muestran los 12 productos y variantes con más unidades entregadas de 30.',
      );
      expect(tabla.closest('.overflow-x-auto')).not.toBeNull();
      expect(document.body.textContent).toMatch(/No descuenta devoluciones/);
      expect(document.body.textContent).not.toMatch(/costo|utilidad|ventas netas/i);
    });

    it('sin productos muestra el vacío y con error permite reintentar', async function () {
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      productosSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló el ranking']))
        .mockResolvedValueOnce(crearProductos({ total: 0, productos: [] }));
      renderizarComo(DUENO, '/reportes/productos');

      const alerta = await screen.findByRole('alert');
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(
        await screen.findByText('No hay productos entregados en este período'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(ventasSimulado).not.toHaveBeenCalled();
      expect(utilidadSimulado).not.toHaveBeenCalled();
    });
  });
});
