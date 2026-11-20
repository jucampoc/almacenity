import type {
  FacturaPorCobrarListada,
  FiltroFacturasPorCobrar,
  PaginaFacturasPorCobrar,
  ResumenFacturasPorCobrar,
} from '@almacenity/tipos';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarTransferenciasEnRevision,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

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
const ETIQUETA = 'Buscar por cliente o teléfono';

function crearFactura(numero: number, cliente: string): FacturaPorCobrarListada {
  return {
    numero,
    fecha: '2026-11-10T15:30:00.000Z',
    fechaVencimiento: null,
    total: 100000,
    saldo: 80000,
    cliente: { id: numero, nombre: cliente },
    pedido: { numero: numero + 100 },
    pagosPendientes: 0,
    disponible: 80000,
    totalAbonado: 20000,
    puedeRegistrarCobro: true,
  };
}

function crearPagina(
  facturas: FacturaPorCobrarListada[],
  total: number,
  pagina: number,
  totalPaginas: number,
  resumen: ResumenFacturasPorCobrar,
): PaginaFacturasPorCobrar {
  return { facturas, total, pagina, porPagina: 1, totalPaginas, resumen };
}

const RESUMEN_GLOBAL = { totalPorCobrar: 240000, antiguedadPromedioDias: 6 };
const RESUMEN_ESQUINA = { totalPorCobrar: 160000.5, antiguedadPromedioDias: 2.5 };
const RESUMEN_TELEFONO = { totalPorCobrar: 80000, antiguedadPromedioDias: 1 };
const RESUMEN_VACIO = { totalPorCobrar: 0, antiguedadPromedioDias: null };

const DATOS: Record<string, PaginaFacturasPorCobrar[]> = {
  '': [
    crearPagina([crearFactura(1, 'Tienda La Esquina')], 3, 1, 3, RESUMEN_GLOBAL),
    crearPagina([crearFactura(2, 'Panadería Sol')], 3, 2, 3, RESUMEN_GLOBAL),
    crearPagina([crearFactura(3, 'Tienda La Esquina Norte')], 3, 3, 3, RESUMEN_GLOBAL),
  ],
  esquina: [
    crearPagina([crearFactura(1, 'Tienda La Esquina')], 2, 1, 2, RESUMEN_ESQUINA),
    crearPagina([crearFactura(3, 'Tienda La Esquina Norte')], 2, 2, 2, RESUMEN_ESQUINA),
  ],
  '300 000': [crearPagina([crearFactura(2, 'Panadería Sol')], 1, 1, 1, RESUMEN_TELEFONO)],
};

function responder(filtro: FiltroFacturasPorCobrar = {}) {
  const paginas = DATOS[filtro.busqueda ?? ''] ?? [crearPagina([], 0, 1, 0, RESUMEN_VACIO)];
  return Promise.resolve(paginas[(filtro.pagina ?? 1) - 1]);
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function campo() {
  return screen.getByLabelText(ETIQUETA);
}

function facturasVisibles() {
  const lista = screen.queryByRole('list', { name: 'Facturas por cobrar' });
  if (!lista) {
    return [];
  }
  return within(lista)
    .getAllByRole('listitem')
    .map(function (item) {
      return item.getAttribute('aria-label');
    });
}

function metricas() {
  return within(screen.getByLabelText('Resumen de facturas por cobrar'))
    .getAllByRole('term')
    .map(function (termino) {
      return normalizar(termino.nextElementSibling?.textContent ?? null);
    });
}

function llamadas() {
  return listarSimulado.mock.calls.map(function ([filtro]) {
    return filtro;
  });
}

async function abrir() {
  const usuario = userEvent.setup();
  renderizarComo(DISTRIBUIDOR, '/cobros');
  await screen.findByRole('listitem', { name: 'Factura #1' });
  return usuario;
}

async function escribir(usuario: ReturnType<typeof userEvent.setup>, texto: string) {
  await usuario.click(campo());
  await usuario.paste(texto);
}

async function esperarTotal(total: string) {
  await waitFor(function () {
    expect(metricas()[0]).toBe(total);
  });
}

async function esperarFacturas(esperadas: string[]) {
  await waitFor(function () {
    expect(facturasVisibles()).toEqual(esperadas);
  });
}

describe('PaginaCobros: búsqueda de facturas por cobrar', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    listarSimulado.mockReset();
    listarSimulado.mockImplementation(responder);
  });

  it('ofrece un campo de búsqueda accesible y empieza sin filtro', async function () {
    await abrir();

    expect(campo()).toHaveAttribute('type', 'search');
    expect(campo()).toHaveAttribute('maxLength', '100');
    expect(campo()).toHaveValue('');
    expect(llamadas()).toEqual([{ pagina: 1 }]);
  });

  it('busca por cliente en el servidor con una sola petición y muestra el resumen filtrado', async function () {
    const usuario = await abrir();
    expect(metricas()).toEqual(['3', '$ 240.000', '6 días']);

    await escribir(usuario, 'esquina');

    await esperarTotal('2');
    expect(facturasVisibles()).toEqual(['Factura #1']);
    expect(llamadas()).toEqual([{ pagina: 1 }, { pagina: 1, busqueda: 'esquina' }]);
    expect(metricas()).toEqual(['2', '$ 160.000,5', '2,5 días']);
  });

  it('espera a que se deje de escribir: varias pulsaciones seguidas hacen una sola petición', async function () {
    await abrir();

    act(function () {
      let valor = '';
      for (const letra of 'esquina') {
        valor += letra;
        fireEvent.change(campo(), { target: { value: valor } });
      }
    });
    expect(llamadas()).toEqual([{ pagina: 1 }]);

    await esperarTotal('2');
    expect(llamadas()).toEqual([{ pagina: 1 }, { pagina: 1, busqueda: 'esquina' }]);
  });

  it('busca por teléfono enviando el texto recortado', async function () {
    const usuario = await abrir();

    await escribir(usuario, '  300 000  ');

    await esperarFacturas(['Factura #2']);
    expect(llamadas()).toEqual([{ pagina: 1 }, { pagina: 1, busqueda: '300 000' }]);
    expect(metricas()).toEqual(['1', '$ 80.000', '1 día']);
  });

  it('escribir solo espacios no filtra ni hace otra petición', async function () {
    const usuario = await abrir();

    await escribir(usuario, '   ');
    await new Promise(function (resolver) {
      setTimeout(resolver, 400);
    });

    expect(llamadas()).toEqual([{ pagina: 1 }]);
    expect(facturasVisibles()).toEqual(['Factura #1']);
  });

  it('al borrar el texto vuelve al listado sin filtro y a su resumen', async function () {
    const usuario = await abrir();
    await escribir(usuario, 'esquina');
    await esperarTotal('2');

    await usuario.clear(campo());

    await waitFor(function () {
      expect(metricas()).toEqual(['3', '$ 240.000', '6 días']);
    });
    expect(facturasVisibles()).toEqual(['Factura #1']);
    expect(llamadas().at(-1)).toEqual({ pagina: 1 });
  });

  it('reinicia la paginación a la primera página al cambiar la búsqueda y al volver sin filtro', async function () {
    const usuario = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
    await esperarFacturas(['Factura #1', 'Factura #2']);

    await escribir(usuario, 'esquina');
    await esperarTotal('2');
    expect(facturasVisibles()).toEqual(['Factura #1']);
    expect(llamadas().at(-1)).toEqual({ pagina: 1, busqueda: 'esquina' });

    await usuario.clear(campo());
    await esperarTotal('3');
    await esperarFacturas(['Factura #1']);
    expect(llamadas().at(-1)).toEqual({ pagina: 1 });
    expect(screen.getByRole('button', { name: 'Cargar más' })).toBeInTheDocument();
  });

  it('conserva el filtro y el texto al cargar más páginas', async function () {
    const usuario = await abrir();
    await escribir(usuario, 'esquina');
    await esperarTotal('2');

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    await esperarFacturas(['Factura #1', 'Factura #3']);
    expect(llamadas().at(-1)).toEqual({ pagina: 2, busqueda: 'esquina' });
    expect(campo()).toHaveValue('esquina');
    expect(metricas()).toEqual(['2', '$ 160.000,5', '2,5 días']);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('sin resultados muestra un estado vacío claro con el resumen en cero y permite limpiar', async function () {
    const usuario = await abrir();

    await escribir(usuario, 'nadie');

    expect(
      await screen.findByText('Ninguna factura por cobrar coincide con “nadie”'),
    ).toBeInTheDocument();
    expect(facturasVisibles()).toEqual([]);
    expect(metricas()).toEqual(['0', '$ 0', 'Sin datos suficientes']);
    expect(screen.queryByText('No tienes facturas por cobrar')).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));

    expect(campo()).toHaveValue('');
    await esperarFacturas(['Factura #1']);
    expect(metricas()[0]).toBe('3');
  });

  it('mientras llega la búsqueda no muestra el resumen de otra respuesta', async function () {
    const usuario = await abrir();
    let resolver: (pagina: PaginaFacturasPorCobrar) => void = function () {};
    listarSimulado.mockImplementation(function (filtro) {
      if (filtro?.busqueda !== 'esquina') {
        return responder(filtro);
      }
      return new Promise(function (resolucion) {
        resolver = resolucion;
      });
    });

    await escribir(usuario, 'esquina');

    expect(await screen.findByText('Cargando cobros…')).toBeInTheDocument();
    expect(screen.queryByLabelText('Resumen de facturas por cobrar')).not.toBeInTheDocument();
    resolver(DATOS.esquina[0]);
    await esperarTotal('2');
  });
});
