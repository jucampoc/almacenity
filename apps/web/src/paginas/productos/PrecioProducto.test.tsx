import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PrecioHistorial, ProductoDetalle } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { cancelarPrecio, listarPrecios, programarPrecio } from '../../api/inventario';
import { ESCOBA } from '../../pruebas/inventario';
import { PrecioProducto } from './PrecioProducto';
import { varianteDeEtiqueta } from '../../pruebas/consultas';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarPrecios: vi.fn(),
    programarPrecio: vi.fn(),
    cancelarPrecio: vi.fn(),
  };
});

const listarPreciosSimulado = vi.mocked(listarPrecios);
const programarPrecioSimulado = vi.mocked(programarPrecio);
const cancelarPrecioSimulado = vi.mocked(cancelarPrecio);
const AHORA = new Date('2026-10-07T03:30:00.000Z');
const HOY = '2026-10-06';
const USUARIO = { id: 2, nombre: 'Encargada de prueba' };

const PROGRAMADO = { id: 24, precio: 10900, vigenteDesde: '2026-10-13T05:00:00.000Z' };

function crearRegistro(cambios: Partial<PrecioHistorial>): PrecioHistorial {
  return {
    id: 1,
    precio: 9900,
    vigenteDesde: '2026-10-06T05:00:00.000Z',
    estado: 'vigente',
    usuario: USUARIO,
    origen: 'persona',
    creadoEn: '2026-10-06T05:00:00.000Z',
    ...cambios,
  };
}

function renderizar(cambios: Partial<ProductoDetalle> = {}) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  render(
    <QueryClientProvider client={clienteConsultas}>
      <PrecioProducto producto={{ ...ESCOBA, ...cambios }} />
    </QueryClientProvider>,
  );
  return invalidar;
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function seccion() {
  return screen.getByRole('region', { name: 'Precio' });
}

describe('PrecioProducto', function () {
  beforeEach(function () {
    vi.useFakeTimers({ now: AHORA, shouldAdvanceTime: true });
    listarPreciosSimulado.mockReset();
    programarPrecioSimulado.mockReset();
    cancelarPrecioSimulado.mockReset();
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('muestra el precio vigente y el próximo precio con su fecha', function () {
    renderizar({ precioProgramado: PROGRAMADO });

    const texto = normalizar(seccion().textContent);
    expect(texto).toContain('Precio vigente$ 9.900');
    expect(texto).toContain('Próximo precio: $ 10.900 desde el 13 de octubre de 2026');
  });

  it('sin precio muestra "Sin precio" y la fecha empieza en hoy de Bogotá', function () {
    renderizar({ precioVigente: null });

    expect(seccion()).toHaveTextContent('Sin precio');
    const fecha = screen.getByLabelText('Fecha de inicio');
    expect(fecha).toHaveValue(HOY);
    expect(fecha).toHaveAttribute('min', HOY);
    expect(fecha).toHaveAttribute('type', 'date');
    expect(screen.getByText('Si eliges hoy, el precio rige de inmediato.')).toBeInTheDocument();
  });

  it('guardar con fecha de hoy envía la fecha y el precio interpretado y muestra "Precio actualizado"', async function () {
    programarPrecioSimulado.mockResolvedValue(
      crearRegistro({ id: 25, precio: 12500, vigenteDesde: AHORA.toISOString() }),
    );
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const invalidar = renderizar();

    await usuario.type(screen.getByLabelText('Precio nuevo'), '12.500');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio' }));

    expect(await screen.findByText('Precio actualizado')).toBeInTheDocument();
    expect(programarPrecioSimulado).toHaveBeenCalledWith(1, {
      precio: 12500,
      vigenteDesde: HOY,
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    expect(screen.getByLabelText('Precio nuevo')).toHaveValue('');
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue(HOY);
  });

  it('guardar con fecha futura muestra "Precio programado para el …"', async function () {
    programarPrecioSimulado.mockResolvedValue(
      crearRegistro({
        id: 26,
        precio: 10900.5,
        vigenteDesde: '2026-10-13T05:00:00.000Z',
        estado: 'programado',
      }),
    );
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await usuario.type(screen.getByLabelText('Precio nuevo'), '10.900,5');
    await usuario.clear(screen.getByLabelText('Fecha de inicio'));
    await usuario.type(screen.getByLabelText('Fecha de inicio'), '2026-10-13');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio' }));

    expect(
      await screen.findByText('Precio programado para el 13 de octubre de 2026'),
    ).toBeInTheDocument();
    expect(programarPrecioSimulado).toHaveBeenCalledWith(1, {
      precio: 10900.5,
      vigenteDesde: '2026-10-13',
    });
  });

  it('un monto inválido muestra el error junto al campo y no envía', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await usuario.type(screen.getByLabelText('Precio nuevo'), '12.50');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio' }));

    expect(
      screen.getByText('Escribe un precio válido, por ejemplo 12.500 o 12.500,50'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Precio nuevo')).toHaveAttribute('aria-invalid', 'true');
    expect(programarPrecioSimulado).not.toHaveBeenCalled();
  });

  it('un 409 muestra su mensaje y conserva lo escrito', async function () {
    programarPrecioSimulado.mockRejectedValue(
      new ErrorApi(409, [
        'Ya hay un precio que inicia el 13 de octubre de 2026; cancélalo para programar otro',
      ]),
    );
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    await usuario.type(screen.getByLabelText('Precio nuevo'), '11.000');
    await usuario.clear(screen.getByLabelText('Fecha de inicio'));
    await usuario.type(screen.getByLabelText('Fecha de inicio'), '2026-10-13');
    await usuario.click(screen.getByRole('button', { name: 'Guardar precio' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya hay un precio que inicia el 13 de octubre de 2026; cancélalo para programar otro',
    );
    expect(screen.getByLabelText('Precio nuevo')).toHaveValue('11.000');
  });

  it('cancelar el programado pide confirmación y Cancelar en la confirmación no llama a la api', async function () {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar({ precioProgramado: PROGRAMADO });

    await usuario.click(within(seccion()).getByRole('button', { name: 'Cancelar' }));
    const confirmacion = screen.getByRole('alertdialog');
    expect(confirmacion).toHaveTextContent('El precio de $ 10.900 no entrará en vigencia.');

    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(cancelarPrecioSimulado).not.toHaveBeenCalled();
  });

  it('al confirmar cancela el programado, invalida y avisa', async function () {
    cancelarPrecioSimulado.mockResolvedValue(undefined);
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const invalidar = renderizar({ precioProgramado: PROGRAMADO });

    await usuario.click(within(seccion()).getByRole('button', { name: 'Cancelar' }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar cancelación' }));

    expect(await screen.findByText('Precio programado cancelado')).toBeInTheDocument();
    expect(cancelarPrecioSimulado).toHaveBeenCalledWith(1, 24);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
  });

  it('el historial no se consulta hasta abrirlo y muestra estados, usuario y la hora solo si no inicia a las 00:00', async function () {
    listarPreciosSimulado.mockResolvedValue([
      crearRegistro({
        id: 3,
        precio: 10900,
        vigenteDesde: '2026-10-13T05:00:00.000Z',
        estado: 'programado',
      }),
      crearRegistro({ id: 2, precio: 10500, vigenteDesde: '2026-10-07T03:15:00.000Z' }),
      crearRegistro({ id: 1, estado: 'anterior', vigenteDesde: '2026-10-01T05:00:00.000Z' }),
    ]);
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();

    const boton = screen.getByRole('button', { name: 'Ver historial de precios' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(listarPreciosSimulado).not.toHaveBeenCalled();

    await usuario.click(boton);

    const tabla = await screen.findByRole('table');
    expect(listarPreciosSimulado).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'Ocultar historial de precios' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(normalizar(filas[0].textContent)).toBe(
      '$ 10.90013/10/2026ProgramadoEncargada de prueba',
    );
    expect(normalizar(filas[1].textContent)).toBe(
      '$ 10.5006/10/2026, 10:15 p. m.VigenteEncargada de prueba',
    );
    expect(normalizar(filas[2].textContent)).toBe('$ 9.9001/10/2026AnteriorEncargada de prueba');
    expect(varianteDeEtiqueta(within(filas[0]).getByText('Programado'))).toBe('blue');
    expect(varianteDeEtiqueta(within(filas[1]).getByText('Vigente'))).toBe('green');
    expect(varianteDeEtiqueta(within(filas[2]).getByText('Anterior'))).toBe('neutral');
    expect(screen.getByRole('list', { name: 'Historial de precios' })).toHaveTextContent(
      'Registró Encargada de prueba',
    );
  });

  it('un producto inactivo oculta el formulario de cambio', function () {
    renderizar({ activo: false });

    expect(screen.getByText('Activa el producto para cambiar su precio.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Precio nuevo')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar precio' })).not.toBeInTheDocument();
  });
});
