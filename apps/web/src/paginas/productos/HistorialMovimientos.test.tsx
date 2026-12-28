import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MovimientoHistorial, ProductoDetalle } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { invalidarProductosYAlertas, listarMovimientos } from '../../api/inventario';
import { ESCOBA, TOALLA } from '../../pruebas/inventario';
import { HistorialMovimientos } from './HistorialMovimientos';
import { varianteDeEtiqueta } from '../../pruebas/consultas';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarMovimientos: vi.fn() };
});

const listarMovimientosSimulado = vi.mocked(listarMovimientos);
const AHORA = new Date('2026-10-08T15:00:00.000Z');
const USUARIO = { id: 2, nombre: 'Encargada de prueba' };

function crearMovimiento(
  id: number,
  cambios: Partial<MovimientoHistorial> = {},
): MovimientoHistorial {
  return {
    id,
    fecha: '2026-10-08T14:30:00.000Z',
    tipo: 'entrada',
    cantidad: 5,
    variante: { id: 7, nombre: 'Blanca' },
    costoUnitario: 14000,
    stockResultante: 30,
    motivo: 'Factura 4521',
    usuario: USUARIO,
    origen: 'persona',
    pedidoId: null,
    ...cambios,
  };
}

const SALIDA = crearMovimiento(12, {
  tipo: 'salida',
  cantidad: -1,
  variante: { id: 8, nombre: 'Azul' },
  costoUnitario: 14000.5,
  stockResultante: 1,
  motivo: 'Producto dañado',
});
const AJUSTE = crearMovimiento(11, {
  tipo: 'ajuste',
  cantidad: 2,
  variante: { id: 9, nombre: 'Gris' },
  stockResultante: 20,
  motivo: 'Conteo físico',
});
const ENTRADA = crearMovimiento(10);

function renderizar(producto: ProductoDetalle = TOALLA) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <HistorialMovimientos producto={producto} />
    </QueryClientProvider>,
  );
  return clienteConsultas;
}

async function abrir(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Ver historial de movimientos' }));
}

function filas() {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1);
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

describe('HistorialMovimientos', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    listarMovimientosSimulado.mockReset();
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [SALIDA, AJUSTE, ENTRADA],
      siguienteCursor: null,
    });
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('no consulta hasta abrir y luego muestra cada movimiento con su presentación', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    expect(screen.getByRole('button', { name: 'Ver historial de movimientos' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(listarMovimientosSimulado).not.toHaveBeenCalled();

    await abrir(usuario);

    expect(await screen.findByText('3 movimientos mostrados')).toBeInTheDocument();
    expect(listarMovimientosSimulado).toHaveBeenCalledWith(TOALLA.id, {});
    expect(
      screen.getByRole('button', { name: 'Ocultar historial de movimientos' }),
    ).toHaveAttribute('aria-expanded', 'true');
    const [salida, ajuste, entrada] = filas();
    expect(normalizar(salida.textContent)).toBe(
      '8/10/2026, 9:30 a. m.SalidaAzul−11$ 14.000,5Encargada de pruebaProducto dañado',
    );
    expect(varianteDeEtiqueta(within(salida).getByText('Salida'))).toBe('red');
    expect(within(salida).getByText('−1')).toHaveClass('text-error-texto');
    expect(varianteDeEtiqueta(within(ajuste).getByText('Ajuste'))).toBe('neutral');
    expect(within(ajuste).getByText('+2')).toHaveClass('text-exito-texto');
    expect(varianteDeEtiqueta(within(entrada).getByText('Entrada'))).toBe('green');
    expect(normalizar(entrada.textContent)).toContain('$ 14.000');
    const tarjetas = within(screen.getByRole('list', { name: 'Movimientos' })).getAllByRole(
      'listitem',
    );
    expect(normalizar(tarjetas[0].textContent)).toContain(
      'Stock resultante: 1 · Costo: $ 14.000,5',
    );
    expect(normalizar(tarjetas[0].textContent)).toContain('Variante: Azul');
  });

  it('muestra los nombres legibles de devolución y merma, y el costo vacío', async function () {
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [
        crearMovimiento(21, { tipo: 'devolucion', cantidad: 1, costoUnitario: null }),
        crearMovimiento(20, { tipo: 'merma', cantidad: -1, motivo: null }),
      ],
      siguienteCursor: null,
    });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await abrir(usuario);

    const [devolucion, merma] = await waitFor(filas);
    expect(varianteDeEtiqueta(within(devolucion).getByText('Devolución'))).toBe('orange');
    expect(normalizar(devolucion.textContent)).toContain('—');
    expect(varianteDeEtiqueta(within(merma).getByText('Merma'))).toBe('red');
  });

  it('"Cargar más" pide la página siguiente con el cursor y desaparece cuando no hay más', async function () {
    listarMovimientosSimulado
      .mockResolvedValueOnce({ movimientos: [SALIDA, AJUSTE], siguienteCursor: 'cursor-1' })
      .mockResolvedValueOnce({ movimientos: [ENTRADA], siguienteCursor: null });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await abrir(usuario);
    await screen.findByText('2 movimientos mostrados');

    await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

    expect(await screen.findByText('3 movimientos mostrados')).toBeInTheDocument();
    expect(listarMovimientosSimulado).toHaveBeenLastCalledWith(TOALLA.id, { cursor: 'cursor-1' });
    expect(
      filas().map(function (fila) {
        return within(fila).getAllByRole('cell')[1].textContent;
      }),
    ).toEqual(['Salida', 'Ajuste', 'Entrada']);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('los filtros se envían, reinician la paginación y "Limpiar filtros" los quita', async function () {
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [SALIDA],
      siguienteCursor: 'cursor-1',
    });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await abrir(usuario);
    await screen.findByText('1 movimiento mostrado');
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Desde')).toHaveAttribute('max', '2026-10-08');

    await usuario.selectOptions(screen.getByLabelText('Variante'), 'Azul');
    await usuario.selectOptions(screen.getByLabelText('Tipo'), 'Salida');
    await usuario.type(screen.getByLabelText('Desde'), '2026-10-01');
    await usuario.type(screen.getByLabelText('Hasta'), '2026-10-08');

    await waitFor(function () {
      expect(listarMovimientosSimulado).toHaveBeenLastCalledWith(TOALLA.id, {
        varianteId: 8,
        tipo: 'salida',
        desde: '2026-10-01',
        hasta: '2026-10-08',
      });
    });
    expect(
      listarMovimientosSimulado.mock.calls.every(function ([, filtro]) {
        return filtro.cursor === undefined;
      }),
    ).toBe(true);

    await usuario.click(screen.getByRole('button', { name: 'Limpiar filtros' }));

    expect(screen.getByLabelText('Variante')).toHaveValue('');
    expect(screen.getByLabelText('Tipo')).toHaveValue('');
    expect(screen.getByLabelText('Desde')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument();
    expect(listarMovimientosSimulado).toHaveBeenLastCalledWith(TOALLA.id, {});
  });

  it('desde posterior a hasta muestra el error junto al campo y no consulta', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await abrir(usuario);
    await screen.findByText('3 movimientos mostrados');
    const llamadas = listarMovimientosSimulado.mock.calls.length;

    await usuario.type(screen.getByLabelText('Hasta'), '2026-10-01');
    await waitFor(function () {
      expect(listarMovimientosSimulado.mock.calls.length).toBe(llamadas + 1);
    });
    await usuario.type(screen.getByLabelText('Desde'), '2026-10-05');

    expect(
      screen.getByText('La fecha desde no puede ser posterior a la fecha hasta'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Desde')).toHaveAttribute('aria-invalid', 'true');
    expect(listarMovimientosSimulado.mock.calls.length).toBe(llamadas + 1);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('un producto sin variantes oculta el filtro y la columna de variante', async function () {
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [crearMovimiento(1, { variante: null })],
      siguienteCursor: null,
    });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar(ESCOBA);

    await abrir(usuario);

    await screen.findByText('1 movimiento mostrado');
    expect(screen.queryByLabelText('Variante')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).queryByRole('columnheader', { name: 'Variante' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map(function (encabezado) {
          return encabezado.textContent;
        }),
    ).toEqual(['Fecha', 'Tipo', 'Cantidad', 'Stock', 'Costo', 'Usuario', 'Motivo']);
  });

  it('marca con "Bot" los movimientos de origen bot', async function () {
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [crearMovimiento(1, { origen: 'bot' }), crearMovimiento(2)],
      siguienteCursor: null,
    });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await abrir(usuario);

    const [bot, persona] = await waitFor(filas);
    expect(within(bot).getByText('Bot')).toBeInTheDocument();
    expect(within(persona).queryByText('Bot')).not.toBeInTheDocument();
  });

  it('muestra el vacío sin filtros y con filtros', async function () {
    listarMovimientosSimulado.mockResolvedValue({ movimientos: [], siguienteCursor: null });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await abrir(usuario);

    expect(await screen.findByText('No hay movimientos')).toBeInTheDocument();

    await usuario.selectOptions(screen.getByLabelText('Tipo'), 'Merma');

    expect(await screen.findByText('No hay movimientos con estos filtros')).toBeInTheDocument();
  });

  it('un error permite reintentar', async function () {
    listarMovimientosSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await abrir(usuario);

    await usuario.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('3 movimientos mostrados')).toBeInTheDocument();
  });

  it('se refresca cuando se invalidan productos y alertas tras un movimiento', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const clienteConsultas = renderizar();
    await abrir(usuario);
    await screen.findByText('3 movimientos mostrados');
    const nueva = crearMovimiento(13, { tipo: 'salida', cantidad: -4, stockResultante: 26 });
    listarMovimientosSimulado.mockResolvedValue({
      movimientos: [nueva, SALIDA, AJUSTE, ENTRADA],
      siguienteCursor: null,
    });

    await act(async function () {
      await invalidarProductosYAlertas(clienteConsultas);
    });

    expect(await screen.findByText('4 movimientos mostrados')).toBeInTheDocument();
    expect(within(filas()[0]).getByText('−4')).toBeInTheDocument();
  });
});
