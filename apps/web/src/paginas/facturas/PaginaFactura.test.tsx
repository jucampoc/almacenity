import type {
  DetalleFacturaInterna,
  PaginaFacturas as Pagina,
  ResumenFacturaListado,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { listarFacturas, obtenerFactura } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    obtenerCobroFactura: vi.fn().mockReturnValue(new Promise(function () {})),
  };
});

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarFacturas: vi.fn(), obtenerFactura: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerFactura);
const listarSimulado = vi.mocked(listarFacturas);
const ENCARGADA = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' as const };

function crearDetalle(cambios: Partial<DetalleFacturaInterna> = {}): DetalleFacturaInterna {
  return {
    numero: 8,
    fecha: '2026-11-01T15:00:00.000Z',
    formaPago: 'financiado',
    plazoDias: 30,
    fechaVencimiento: '2026-12-01T15:00:00.000Z',
    total: 63800,
    saldo: 40000,
    estado: 'pendiente',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15, estado: 'facturado' },
    planCuotas: null,
    lineas: [
      {
        varianteId: 10,
        codigo: 'P-007',
        producto: 'Toalla de baño',
        variante: 'Azul',
        codigoVariante: 'T-AZ',
        cantidad: 2,
        precioUnitario: 22000,
        subtotal: 44000,
      },
      {
        varianteId: 11,
        codigo: 'P-001',
        producto: 'Escoba plástica',
        variante: null,
        codigoVariante: null,
        cantidad: 2,
        precioUnitario: 9900,
        subtotal: 19800,
      },
    ],
    pagos: [],
    ...cambios,
  };
}

function crearResumen(numero: number): ResumenFacturaListado {
  return {
    numero,
    fecha: '2026-11-01T15:00:00.000Z',
    formaPago: 'contado',
    plazoDias: null,
    fechaVencimiento: null,
    total: 9900,
    saldo: 9900,
    estado: 'pendiente',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15 },
  };
}

function crearPagina(facturas: ResumenFacturaListado[]): Pagina {
  return { facturas, total: facturas.length, pagina: 1, porPagina: 20, totalPaginas: 1 };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

describe('PaginaFactura', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    listarSimulado.mockReset();
  });

  describe('contenido', function () {
    it('muestra estado, cliente, pedido, fechas, forma de pago, plazo, líneas, total y saldo', async function () {
      obtenerSimulado.mockResolvedValue(crearDetalle());

      renderizarComo(ENCARGADA, '/facturas/8');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
      expect(document.title).toBe('Factura #8 · Almacenity');
      expect(obtenerSimulado).toHaveBeenCalledWith(8);
      expect(
        within(
          screen.getByRole('heading', { level: 1, name: 'Factura #8' })
            .parentElement as HTMLElement,
        ).getByText('Pendiente'),
      ).toBeInTheDocument();
      const datos = normalizar(
        screen.getByRole('region', { name: 'Datos de la factura' }).textContent,
      );
      expect(datos).toContain('ClienteTienda La Esquina');
      expect(datos).toContain('PedidoPedido #15');
      expect(datos).toContain('Facturado');
      expect(datos).toContain(`Fecha${normalizar(formatearFecha('2026-11-01T15:00:00.000Z'))}`);
      expect(datos).toContain('Forma de pagoFinanciado');
      expect(datos).toContain('Plazo30 días');
      expect(datos).toContain(
        `Vencimiento${normalizar(formatearFecha('2026-12-01T15:00:00.000Z'))}`,
      );

      const [conVariante, sinVariante] = within(
        screen.getByRole('list', { name: 'Líneas de la factura' }),
      ).getAllByRole('listitem');
      const primera = normalizar(conVariante.textContent);
      expect(primera).toContain('2 ×');
      expect(primera).toContain('Toalla de baño');
      expect(primera).toContain('Azul');
      expect(primera).toContain('P-007 · T-AZ');
      expect(primera).toContain(`${normalizar(formatearPesos(22000))} c/u`);
      expect(primera).toContain(normalizar(formatearPesos(44000)));
      const segunda = normalizar(sinVariante.textContent);
      expect(segunda).toContain('Escoba plástica');
      expect(segunda).not.toContain('P-001 ·');
      expect(segunda).toContain(normalizar(formatearPesos(19800)));

      const pagina = normalizar(document.body.textContent);
      expect(pagina).toContain(`Total${normalizar(formatearPesos(63800))}`);
      expect(pagina).toContain(`Saldo${normalizar(formatearPesos(40000))}`);
    });

    it('una factura de contado indica que plazo y vencimiento no aplican', async function () {
      obtenerSimulado.mockResolvedValue(
        crearDetalle({ formaPago: 'contado', plazoDias: null, fechaVencimiento: null }),
      );

      renderizarComo(ENCARGADA, '/facturas/8');

      const datos = await screen.findByRole('region', { name: 'Datos de la factura' });
      const texto = normalizar(datos.textContent);
      expect(texto).toContain('Forma de pagoContado');
      expect(texto).toContain('PlazoNo aplica');
      expect(texto).toContain('VencimientoNo aplica');
    });

    describe('plan de cuotas', function () {
      const PLAN = {
        periodicidad: 'mensual' as const,
        numeroCuotas: 3,
        fechaInicio: '2026-11-30',
        cuotas: [
          {
            numero: 1,
            fecha: '2026-11-30',
            vencimiento: '2026-12-01T04:59:59.999Z',
            monto: 21266.66,
            pagado: 0,
            credito: 0,
            enVerificacion: 0,
            saldo: 21266.66,
            porCobrar: 21266.66,
            vencida: false,
            estado: 'pendiente' as const,
          },
          {
            numero: 2,
            fecha: '2026-12-30',
            vencimiento: '2026-12-31T04:59:59.999Z',
            monto: 21266.66,
            pagado: 0,
            credito: 0,
            enVerificacion: 0,
            saldo: 21266.66,
            porCobrar: 21266.66,
            vencida: false,
            estado: 'pendiente' as const,
          },
          {
            numero: 3,
            fecha: '2027-01-30',
            vencimiento: '2027-01-31T04:59:59.999Z',
            monto: 99999.99,
            pagado: 0,
            credito: 0,
            enVerificacion: 0,
            saldo: 99999.99,
            porCobrar: 99999.99,
            vencida: false,
            estado: 'pendiente' as const,
          },
        ],
      };

      function conPlan(cambios: Partial<DetalleFacturaInterna> = {}) {
        return crearDetalle({
          plazoDias: 91,
          fechaVencimiento: '2027-01-31T04:59:59.999Z',
          planCuotas: PLAN,
          ...cambios,
        });
      }

      function filas() {
        return within(screen.getByRole('table', { name: 'Cuotas de la factura' }))
          .getAllByRole('row')
          .slice(1);
      }

      beforeEach(function () {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-10T15:00:00.000Z'));
      });

      afterEach(function () {
        vi.useRealTimers();
      });

      it('sustituye el plazo por la periodicidad y el número de cuotas', async function () {
        obtenerSimulado.mockResolvedValue(conPlan());

        renderizarComo(ENCARGADA, '/facturas/8');

        const datos = normalizar(
          (await screen.findByRole('region', { name: 'Datos de la factura' })).textContent,
        );
        expect(datos).toContain('Plan de cuotasMensual · 3 cuotas');
        expect(datos).not.toContain('Plazo');
        expect(datos).toContain(
          `Vencimiento${normalizar(formatearFecha('2027-01-31T04:59:59.999Z'))}`,
        );
        expect(normalizar(document.body.textContent)).toContain(
          'Plan de cuotas: Mensual · 3 cuotas',
        );
      });

      const CON_ESTADOS = {
        ...PLAN,
        numeroCuotas: 4,
        cuotas: [
          {
            ...PLAN.cuotas[0],
            pagado: 15000,
            credito: 6266.66,
            saldo: 0,
            porCobrar: 0,
            estado: 'cubierta' as const,
          },
          {
            ...PLAN.cuotas[1],
            enVerificacion: 21266.66,
            porCobrar: 0,
            estado: 'en_verificacion' as const,
          },
          {
            ...PLAN.cuotas[2],
            pagado: 1000.5,
            enVerificacion: 2000,
            saldo: 98999.49,
            porCobrar: 96999.49,
            estado: 'parcial' as const,
          },
          {
            numero: 4,
            fecha: '2027-02-28',
            vencimiento: '2027-03-01T04:59:59.999Z',
            monto: 500,
            pagado: 0,
            credito: 0,
            enVerificacion: 0,
            saldo: 500,
            porCobrar: 500,
            vencida: true,
            estado: 'vencida' as const,
          },
        ],
      };

      function contenidoFilas() {
        return filas().map(function (fila) {
          return [
            ...within(fila).getAllByRole('rowheader'),
            ...within(fila).getAllByRole('cell'),
          ].map(function (celda) {
            return normalizar(celda.textContent);
          });
        });
      }

      it('muestra en cada cuota el vencimiento, los importes y el estado que envía el servidor', async function () {
        obtenerSimulado.mockResolvedValue(conPlan({ planCuotas: CON_ESTADOS }));

        renderizarComo(ENCARGADA, '/facturas/8');

        await screen.findByRole('region', { name: 'Calendario de cuotas' });
        expect(
          within(screen.getByRole('table', { name: 'Cuotas de la factura' }))
            .getAllByRole('columnheader')
            .map(function (celda) {
              return celda.textContent;
            }),
        ).toEqual([
          'Cuota',
          'Vencimiento',
          'Monto',
          'Pagado',
          'Crédito',
          'En verificación',
          'Saldo',
          'Por cobrar',
          'Estado',
        ]);
        expect(contenidoFilas()).toEqual(
          CON_ESTADOS.cuotas.map(function (cuota, indice) {
            return [
              String(cuota.numero),
              normalizar(formatearFecha(cuota.vencimiento)),
              ...[
                cuota.monto,
                cuota.pagado,
                cuota.credito,
                cuota.enVerificacion,
                cuota.saldo,
                cuota.porCobrar,
              ].map(function (valor) {
                return normalizar(formatearPesos(valor));
              }),
              ['Cubierta con crédito', 'En verificación', 'Abono parcial', 'Vencida'][indice],
            ];
          }),
        );
      });

      it('destaca la primera cuota con importe por cobrar, sin elegirla por fecha', async function () {
        obtenerSimulado.mockResolvedValue(conPlan({ planCuotas: CON_ESTADOS }));

        renderizarComo(ENCARGADA, '/facturas/8');

        const proxima = await screen.findByRole('region', { name: 'Próxima cuota' });
        const texto = normalizar(proxima.textContent);
        expect(texto).toContain('Cuota3 de 4');
        expect(texto).toContain(
          `Vence el${normalizar(formatearFecha('2027-01-31T04:59:59.999Z'))}`,
        );
        expect(texto).toContain(`Por cobrar${normalizar(formatearPesos(96999.49))}`);
        expect(
          filas().map(function (fila) {
            return fila.getAttribute('aria-current');
          }),
        ).toEqual([null, null, 'true', null]);
      });

      it('sin cuotas por cobrar lo indica y no destaca cuotas pagadas, cubiertas ni reservadas', async function () {
        obtenerSimulado.mockResolvedValue(
          conPlan({
            planCuotas: {
              ...CON_ESTADOS,
              numeroCuotas: 3,
              cuotas: [
                CON_ESTADOS.cuotas[0],
                CON_ESTADOS.cuotas[1],
                {
                  ...PLAN.cuotas[2],
                  pagado: 99999.99,
                  saldo: 0,
                  porCobrar: 0,
                  estado: 'pagada' as const,
                },
              ],
            },
          }),
        );

        renderizarComo(ENCARGADA, '/facturas/8');

        expect(await screen.findByText('No hay cuotas pendientes por cobrar.')).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Próxima cuota' })).not.toBeInTheDocument();
        expect(
          filas().every(function (fila) {
            return !fila.hasAttribute('aria-current');
          }),
        ).toBe(true);
      });

      it('una factura pagada o anulada muestra el calendario sin próxima cuota', async function () {
        obtenerSimulado.mockResolvedValue(conPlan({ estado: 'pagada', saldo: 0 }));

        renderizarComo(ENCARGADA, '/facturas/8');

        await screen.findByRole('region', { name: 'Calendario de cuotas' });
        expect(filas()).toHaveLength(3);
        expect(
          filas().every(function (fila) {
            return !fila.hasAttribute('aria-current');
          }),
        ).toBe(true);
        expect(screen.queryByRole('region', { name: 'Próxima cuota' })).not.toBeInTheDocument();
        expect(screen.queryByText('No hay cuotas pendientes por cobrar.')).not.toBeInTheDocument();
      });

      it('una sola cuota se describe en singular', async function () {
        obtenerSimulado.mockResolvedValue(
          conPlan({ planCuotas: { ...PLAN, numeroCuotas: 1, cuotas: [PLAN.cuotas[1]] } }),
        );

        renderizarComo(ENCARGADA, '/facturas/8');

        const datos = await screen.findByRole('region', { name: 'Datos de la factura' });
        expect(normalizar(datos.textContent)).toContain('Plan de cuotasMensual · 1 cuota');
      });

      it('sin plan no muestra calendario y conserva el plazo', async function () {
        obtenerSimulado.mockResolvedValue(crearDetalle());

        renderizarComo(ENCARGADA, '/facturas/8');

        const datos = await screen.findByRole('region', { name: 'Datos de la factura' });
        expect(normalizar(datos.textContent)).toContain('Plazo30 días');
        expect(
          screen.queryByRole('region', { name: 'Calendario de cuotas' }),
        ).not.toBeInTheDocument();
      });
    });

    it('no muestra teléfono, dirección, costos ni datos fiscales', async function () {
      obtenerSimulado.mockResolvedValue(crearDetalle());

      renderizarComo(ENCARGADA, '/facturas/8');

      await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
      expect(screen.getByRole('main').textContent).not.toMatch(
        /\b(teléfono|dirección|costos?|NIT|CUFE|DIAN|IVA|impuestos?)\b/i,
      );
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', function () {
      obtenerSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );

      renderizarComo(ENCARGADA, '/facturas/8');

      expect(obtenerEstado()).toHaveTextContent('Cargando la factura…');
    });

    it('muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']));
      obtenerSimulado.mockResolvedValue(crearDetalle());
      renderizarComo(ENCARGADA, '/facturas/8');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledTimes(2);
    });

    it('una factura inexistente muestra el aviso y el acceso al listado', async function () {
      obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['La factura no existe']));

      renderizarComo(ENCARGADA, '/facturas/99');

      expect(
        await screen.findByRole('heading', { name: 'No encontramos esta factura' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Ir a facturas' })).toHaveAttribute(
        'href',
        '/facturas',
      );
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    });

    it.each(['abc', '0', '1.5', '2e3'])(
      'un número inválido %s se trata como inexistente sin consultar',
      async function (numero) {
        renderizarComo(ENCARGADA, `/facturas/${numero}`);

        expect(
          await screen.findByRole('heading', { name: 'No encontramos esta factura' }),
        ).toBeInTheDocument();
        expect(obtenerSimulado).not.toHaveBeenCalled();
      },
    );
  });

  describe('navegación', function () {
    it('desde una tarjeta del listado se abre su detalle', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValue(crearPagina([crearResumen(8), crearResumen(9)]));
      obtenerSimulado.mockResolvedValue(crearDetalle());
      const enrutador = renderizarComo(ENCARGADA, '/facturas');

      const enlace = await screen.findByRole('link', { name: 'Ver factura #8' });
      expect(enlace).toHaveAttribute('href', '/facturas/8');
      await usuario.click(enlace);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/facturas/8');
    });

    it('Volver a facturas conserva los filtros de la URL', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValue(crearPagina([crearResumen(8)]));
      obtenerSimulado.mockResolvedValue(crearDetalle());
      const filtros = '?estado=pagada&desde=2026-10-01&hasta=2026-10-31&clienteId=4';
      const enrutador = renderizarComo(ENCARGADA, `/facturas${filtros}`);
      await usuario.click(await screen.findByRole('link', { name: 'Ver factura #8' }));
      await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
      expect(enrutador.state.location.search).toBe(filtros);
      expect(enrutador.state.location.state).toBeNull();

      const volver = screen.getByRole('link', { name: 'Volver a facturas' });
      expect(volver).toHaveAttribute('href', `/facturas${filtros}`);
      await usuario.click(volver);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/facturas');
      });
      expect(enrutador.state.location.search).toBe(filtros);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({
          estado: 'pagada',
          clienteId: 4,
          desde: '2026-10-01',
          hasta: '2026-10-31',
          pagina: 1,
        });
      });
    });

    it('el enlace de cada tarjeta lleva los filtros en la query string', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearResumen(8)]));
      const filtros = '?estado=anulada&clienteId=4&desde=2026-10-01';

      renderizarComo(ENCARGADA, `/facturas${filtros}`);

      expect(await screen.findByRole('link', { name: 'Ver factura #8' })).toHaveAttribute(
        'href',
        `/facturas/8${filtros}`,
      );
    });

    it('sin filtros el enlace de la tarjeta no agrega query string', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearResumen(8)]));

      renderizarComo(ENCARGADA, '/facturas');

      expect(await screen.findByRole('link', { name: 'Ver factura #8' })).toHaveAttribute(
        'href',
        '/facturas/8',
      );
    });

    it('abrir directamente un detalle con filtros permite volver al listado filtrado', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockResolvedValue(crearDetalle());
      listarSimulado.mockResolvedValue(crearPagina([crearResumen(8)]));
      const filtros = '?estado=pagada&hasta=2026-10-31&clienteId=4';
      const enrutador = renderizarComo(ENCARGADA, `/facturas/8${filtros}`);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledWith(8);
      const volver = screen.getByRole('link', { name: 'Volver a facturas' });
      expect(volver).toHaveAttribute('href', `/facturas${filtros}`);

      await usuario.click(volver);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/facturas');
      });
      expect(enrutador.state.location.search).toBe(filtros);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({
          estado: 'pagada',
          clienteId: 4,
          hasta: '2026-10-31',
          pagina: 1,
        });
      });
    });

    it('al abrir el detalle directamente sin filtros vuelve al listado sin filtros', async function () {
      obtenerSimulado.mockResolvedValue(crearDetalle());

      renderizarComo(ENCARGADA, '/facturas/8');

      expect(await screen.findByRole('link', { name: 'Volver a facturas' })).toHaveAttribute(
        'href',
        '/facturas',
      );
    });

    it('sin facturas.ver el detalle termina en /sin-permiso sin consultar', async function () {
      const enrutador = renderizarComo(
        { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' as const },
        '/facturas/8',
      );

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(obtenerSimulado).not.toHaveBeenCalled();
    });
  });

  describe('impresión', function () {
    async function abrir(cambios: Partial<DetalleFacturaInterna> = {}) {
      obtenerSimulado.mockResolvedValue(crearDetalle(cambios));
      renderizarComo(ENCARGADA, '/facturas/8?estado=pagada');
      await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
    }

    afterEach(function () {
      vi.restoreAllMocks();
    });

    it('Imprimir abre el diálogo de impresión del navegador', async function () {
      const usuario = userEvent.setup();
      const imprimir = vi.spyOn(window, 'print').mockImplementation(function () {
        return undefined;
      });
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Imprimir' }));

      expect(imprimir).toHaveBeenCalledTimes(1);
    });

    it('solo ofrece Imprimir cuando la factura cargó', async function () {
      obtenerSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      renderizarComo(ENCARGADA, '/facturas/8');

      expect(obtenerEstado()).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Imprimir' })).not.toBeInTheDocument();
    });

    it('no ofrece Imprimir para una factura inexistente', async function () {
      obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['La factura no existe']));
      renderizarComo(ENCARGADA, '/facturas/99');

      await screen.findByRole('heading', { name: 'No encontramos esta factura' });
      expect(screen.queryByRole('button', { name: 'Imprimir' })).not.toBeInTheDocument();
    });

    function tabla() {
      return screen.getByRole('table', { name: 'Factura para imprimir' });
    }

    function filasEncabezado() {
      return within(tabla()).getAllByRole('rowgroup')[0].querySelectorAll('tr');
    }

    it('la tabla para papel solo se muestra al imprimir y la lista de pantalla se oculta', async function () {
      await abrir();

      expect(tabla().className).toContain('hidden');
      expect(tabla().className).toContain('print:table');
      expect(screen.getByRole('list', { name: 'Líneas de la factura' }).className).toContain(
        'print:hidden',
      );
    });

    it('el encabezado repetible está en el thead con la identificación y los títulos de columnas', async function () {
      await abrir();

      const thead = tabla().querySelector('thead') as HTMLElement;
      expect(thead).not.toBeNull();
      expect(thead.className).toContain('table-header-group');
      const filas = filasEncabezado();
      expect(filas).toHaveLength(2);
      expect(filas[0]).toHaveAccessibleName('Encabezado de la factura');
      expect(filas[1]).toHaveAccessibleName('Columnas de productos');
      expect(filas[0].parentElement).toBe(thead);
      expect(filas[1].parentElement).toBe(thead);
    });

    function celdaIdentificacion() {
      const identificacion = within(tabla()).getByRole('row', { name: 'Encabezado de la factura' });
      return within(identificacion).getByRole('columnheader');
    }

    it('la fila de identificación ocupa todo el ancho con todos los datos de la factura y el pedido', async function () {
      await abrir();

      const celda = celdaIdentificacion();
      expect(celda).toHaveAttribute('colspan', '6');
      expect(celda.closest('thead')).toBe(tabla().querySelector('thead'));
      const texto = normalizar(celda.textContent);
      expect(texto).toContain('Factura #8');
      expect(texto).toContain('Pendiente');
      expect(texto).toContain('Cliente: Tienda La Esquina');
      expect(texto).toContain(`Fecha: ${normalizar(formatearFecha('2026-11-01T15:00:00.000Z'))}`);
      expect(texto).toContain('Pedido #15');
      expect(texto).toContain('Estado del pedido: Facturado');
      expect(texto).toContain('Forma de pago: Financiado');
      expect(texto).toContain('Plazo: 30 días');
      expect(texto).toContain(
        `Vencimiento: ${normalizar(formatearFecha('2026-12-01T15:00:00.000Z'))}`,
      );
      expect(texto).not.toMatch(/teléfono|dirección|NIT/i);
    });

    it('el encabezado repetible de una factura de contado indica que no aplica vencimiento', async function () {
      await abrir({ formaPago: 'contado', plazoDias: null, fechaVencimiento: null });

      const texto = normalizar(celdaIdentificacion().textContent);
      expect(texto).toContain('Forma de pago: Contado');
      expect(texto).toContain('Plazo: No aplica');
      expect(texto).toContain('Vencimiento: No aplica');
    });

    it('el encabezado repetible muestra el estado actual del pedido', async function () {
      await abrir({ estado: 'anulada', pedido: { numero: 15, estado: 'cancelado' } });

      const texto = normalizar(celdaIdentificacion().textContent);
      expect(texto).toContain('Factura anulada');
      expect(texto).toContain('Estado del pedido: Cancelado');
    });

    it('los títulos de columnas se repiten con el encabezado', async function () {
      await abrir();

      const columnas = within(tabla()).getByRole('row', { name: 'Columnas de productos' });
      expect(
        within(columnas)
          .getAllByRole('columnheader')
          .map(function (celda) {
            return [celda.textContent, celda.getAttribute('scope')];
          }),
      ).toEqual([
        ['Cant.', 'col'],
        ['Producto', 'col'],
        ['Variante', 'col'],
        ['Código', 'col'],
        ['Precio unitario', 'col'],
        ['Subtotal', 'col'],
      ]);
    });

    it('las líneas van en el cuerpo de la tabla, en COP y sin partirse entre páginas', async function () {
      await abrir();

      const cuerpo = tabla().querySelector('tbody') as HTMLElement;
      const filas = within(cuerpo).getAllByRole('row');
      for (const fila of filas) {
        expect(fila.className).toContain('break-inside-avoid');
      }
      expect(
        filas.map(function (fila) {
          return within(fila)
            .getAllByRole('cell')
            .map(function (celda) {
              return normalizar(celda.textContent);
            });
        }),
      ).toEqual([
        [
          '2',
          'Toalla de baño',
          'Azul',
          'P-007 · T-AZ',
          normalizar(formatearPesos(22000)),
          normalizar(formatearPesos(44000)),
        ],
        [
          '2',
          'Escoba plástica',
          '—',
          'P-001',
          normalizar(formatearPesos(9900)),
          normalizar(formatearPesos(19800)),
        ],
      ]);
      expect(normalizar(formatearPesos(63800))).toBe('$ 63.800');
    });

    it('en papel no se duplica la identificación fuera del encabezado repetible', async function () {
      await abrir();

      expect(
        (screen.getByRole('heading', { level: 1, name: 'Factura #8' }).parentElement as HTMLElement)
          .className,
      ).toContain('print:hidden');
      expect(screen.getByRole('region', { name: 'Datos de la factura' }).className).toContain(
        'print:hidden',
      );
      expect(screen.getByRole('heading', { name: 'Productos' }).className).toContain(
        'print:hidden',
      );
    });

    it('forma de pago, plazo y vencimiento también se imprimen al final, fuera de la tabla', async function () {
      await abrir();

      const condiciones = screen.getByText(/^Forma de pago: Financiado ·/, { selector: 'p' });
      expect(condiciones.className).toContain('print:block');
      expect(normalizar(condiciones.textContent)).toBe(
        `Forma de pago: Financiado · Plazo: 30 días · Vencimiento: ${normalizar(
          formatearFecha('2026-12-01T15:00:00.000Z'),
        )}`,
      );
      expect(tabla().contains(condiciones)).toBe(false);
    });

    it('no muestra notas ni advertencias sobre los importes o el documento', async function () {
      await abrir();

      expect(screen.getByRole('main').textContent).not.toMatch(
        /pesos colombianos|\(COP\)|documento interno|no reemplaza|factura electrónica/i,
      );
    });

    it('oculta al imprimir el enlace de volver y el botón Imprimir', async function () {
      await abrir();

      expect(screen.getByRole('link', { name: 'Volver a facturas' }).className).toContain(
        'print:hidden',
      );
      expect(
        (screen.getByRole('button', { name: 'Imprimir' }).parentElement as HTMLElement).className,
      ).toContain('print:hidden');
    });

    it('identifica claramente una factura anulada en pantalla y en cada página impresa', async function () {
      await abrir({ estado: 'anulada', pedido: { numero: 15, estado: 'cancelado' } });

      const marca = screen.getByRole('note');
      expect(marca).toHaveTextContent('Factura anulada');
      expect(marca.className).toContain('uppercase');
      const identificacion = within(tabla()).getByRole('row', { name: 'Encabezado de la factura' });
      const enEncabezado = within(identificacion).getByText('Factura anulada');
      expect(enEncabezado.className).toContain('uppercase');
      expect(enEncabezado.className).toContain('text-error-texto');
    });

    it('una factura vigente no lleva la marca de anulada', async function () {
      await abrir();

      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      expect(screen.queryByText('Factura anulada')).not.toBeInTheDocument();
    });
  });
});
