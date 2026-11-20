import type { FacturaPorCobrarListada, PaginaFacturasPorCobrar } from '@almacenity/tipos';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarFacturasPorCobrar);
const DISTRIBUIDOR = { id: 4, nombre: 'Distribuidor de prueba', rol: 'distribuidor' as const };

function crearFactura(cambios: Partial<FacturaPorCobrarListada> = {}): FacturaPorCobrarListada {
  return {
    numero: 31,
    fecha: '2026-11-10T15:30:00.000Z',
    fechaVencimiento: '2026-12-10T04:59:59.999Z',
    total: 100000,
    saldo: 80000,
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 57 },
    pagosPendientes: 25000.5,
    disponible: 54999.5,
    totalAbonado: 20000,
    ...cambios,
  };
}

function resumenDe(facturas: FacturaPorCobrarListada[]) {
  return {
    totalPorCobrar: facturas.reduce(function (suma, factura) {
      return suma + factura.saldo;
    }, 0),
    antiguedadPromedioDias: facturas.length === 0 ? null : 3,
  };
}

function crearPagina(
  facturas: FacturaPorCobrarListada[],
  cambios: Partial<PaginaFacturasPorCobrar> = {},
): PaginaFacturasPorCobrar {
  return {
    facturas,
    total: facturas.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    resumen: resumenDe(facturas),
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function dato(etiqueta: string, valor: string): string {
  return `${etiqueta}${normalizar(valor)}`;
}

function tarjeta(numero: number) {
  return screen.findByRole('listitem', { name: `Factura #${numero}` });
}

function abrir() {
  renderizarComo(DISTRIBUIDOR, '/cobros');
}

describe('PaginaCobros', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    listarSimulado.mockReset();
  });

  describe('contenido', function () {
    it('muestra factura, cliente, pedido, fechas, total, saldo, pendientes y disponible en pesos', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

      abrir();

      const factura = await tarjeta(31);
      expect(document.title).toBe('Cobros · Almacenity');
      expect(screen.getByRole('heading', { level: 1, name: 'Cobros' })).toBeInTheDocument();
      expect(screen.getByText('1 factura por cobrar')).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
      expect(within(factura).getByRole('heading', { name: 'Factura #31' })).toBeInTheDocument();
      const texto = normalizar(factura.textContent);
      expect(texto).toContain('Tienda La Esquina');
      expect(texto).toContain('PedidoPedido #57');
      expect(texto).toContain(dato('Fecha', formatearFecha('2026-11-10T15:30:00.000Z')));
      expect(texto).toContain(dato('Vencimiento', formatearFecha('2026-12-10T04:59:59.999Z')));
      expect(texto).toContain(dato('Total', formatearPesos(100000)));
      expect(texto).toContain(dato('Saldo', formatearPesos(80000)));
      expect(texto).toContain(dato('Pagos pendientes', formatearPesos(25000.5)));
      expect(texto).toContain(dato('Disponible para cobrar', formatearPesos(54999.5)));
      expect(texto).toContain(normalizar('$ 54.999,5'));
      expect(texto).not.toContain('Los pagos pendientes ya cubren el saldo');
    });

    it('muestra total, abonado y saldo de la api y la barra con el porcentaje pagado', async function () {
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ total: 100000, saldo: 90000, totalAbonado: 25000 })]),
      );

      abrir();

      const factura = await tarjeta(31);
      const montos = within(factura).getByLabelText('Montos de la factura #31');
      expect(
        within(montos)
          .getAllByRole('term')
          .map(function (termino) {
            return normalizar(`${termino.textContent}${termino.nextElementSibling?.textContent}`);
          }),
      ).toEqual([
        dato('Total', formatearPesos(100000)),
        dato('Abonado', formatearPesos(25000)),
        dato('Saldo', formatearPesos(90000)),
      ]);
      const barra = within(factura).getByRole('progressbar', { name: 'Pagado de la factura #31' });
      expect(barra).toHaveAttribute('aria-valuenow', '25');
      expect(barra).toHaveAttribute('aria-valuetext', '25 % pagado');
      expect((barra.firstElementChild as HTMLElement).style.width).toBe('25%');
      expect(factura).toHaveTextContent('25 %');
    });

    it('una factura sin vencimiento indica que no aplica', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura({ fechaVencimiento: null })]));

      abrir();

      expect(normalizar((await tarjeta(31)).textContent)).toContain('VencimientoNo aplica');
    });

    it('con disponible en 0 muestra $ 0 y explica que no se puede iniciar un cobro', async function () {
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ saldo: 50000, pagosPendientes: 50000, disponible: 0 })]),
      );

      abrir();

      const factura = await tarjeta(31);
      expect(normalizar(factura.textContent)).toContain(
        dato('Disponible para cobrar', formatearPesos(0)),
      );
      expect(factura).toHaveTextContent(
        'Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.',
      );
      expect(within(factura).queryByRole('button')).not.toBeInTheDocument();
      expect(within(factura).queryByRole('link')).not.toBeInTheDocument();
    });

    it('lista varias facturas en el orden de la api con el total', async function () {
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ numero: 40 }), crearFactura({ numero: 12 })]),
      );

      abrir();

      await tarjeta(40);
      expect(screen.getByText('2 facturas por cobrar')).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Facturas por cobrar' }))
          .getAllByRole('listitem')
          .map(function (item) {
            return item.getAttribute('aria-label');
          }),
      ).toEqual(['Factura #40', 'Factura #12']);
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', function () {
      listarSimulado.mockReturnValue(new Promise(function () {}));

      abrir();

      return screen.findByRole('status').then(function (estado) {
        expect(estado).toHaveTextContent('Cargando cobros…');
      });
    });

    it('muestra la lista vacía sin Cargar más', async function () {
      listarSimulado.mockResolvedValue(crearPagina([]));

      abrir();

      expect(await screen.findByText('No tienes facturas por cobrar')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Facturas por cobrar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la consulta inicial muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']))
        .mockResolvedValueOnce(crearPagina([crearFactura()]));

      abrir();

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(31)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(2);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
    });
  });

  describe('paginación', function () {
    const PRIMERA = crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = crearPagina([crearFactura({ numero: 8 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      abrir();
      await tarjeta(9);
      const boton = screen.getByRole('button', { name: 'Cargar más' });
      expect(boton.className).toContain('min-h-12');

      await usuario.click(boton);

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('mientras carga la página siguiente deshabilita el botón', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockReturnValueOnce(new Promise(function () {}));
      abrir();
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      const cargando = await screen.findByRole('button', { name: 'Cargando…' });
      expect(cargando).toBeDisabled();
      expect(listarSimulado).toHaveBeenCalledTimes(2);
    });

    it('si falla la página siguiente conserva las anteriores y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      abrir();
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });
});
