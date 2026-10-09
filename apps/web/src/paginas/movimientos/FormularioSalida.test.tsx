import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MovimientoRegistrado } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarProductos, obtenerProducto, registrarSalida } from '../../api/inventario';
import { aResumen, ESCOBA, TOALLA } from '../../pruebas/inventario';
import { agregarProducto, normalizar, renderizarMovimientos } from '../../pruebas/movimientos';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    obtenerProducto: vi.fn(),
    registrarSalida: vi.fn(),
  };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const obtenerProductoSimulado = vi.mocked(obtenerProducto);
const registrarSalidaSimulado = vi.mocked(registrarSalida);
const CLAVE_BORRADOR = 'almacenity.borrador.salida';
const RUTA = '/movimientos?tipo=salida';

const REGISTRADOS: MovimientoRegistrado[] = [
  {
    id: 66,
    varianteId: 1,
    producto: { id: 1, codigo: 'P-001', nombre: 'Escoba plástica' },
    variante: 'Única',
    tipo: 'salida',
    cantidad: -5,
    costoUnitario: 6500,
    stockResultante: 35,
    costoPromedioResultante: 6500,
    fecha: '2026-10-07T04:18:07.995Z',
  },
  {
    id: 67,
    varianteId: 7,
    producto: { id: 7, codigo: 'P-007', nombre: 'Toalla de baño' },
    variante: 'Blanca',
    tipo: 'salida',
    cantidad: -3,
    costoUnitario: 14000,
    stockResultante: 22,
    costoPromedioResultante: 14000,
    fecha: '2026-10-07T04:18:07.998Z',
  },
];

async function agregarEscobaYToallaBlanca(usuario: ReturnType<typeof userEvent.setup>) {
  await agregarProducto(usuario, 'esc', /Escoba plástica/);
  await screen.findByRole('listitem', { name: 'Escoba plástica' });
  await agregarProducto(usuario, 'toa', /Toalla de baño/, /Blanca/);
  await screen.findByRole('listitem', { name: 'Toalla de baño (Blanca)' });
}

async function escribir(
  usuario: ReturnType<typeof userEvent.setup>,
  etiqueta: string,
  valor: string,
) {
  await usuario.clear(screen.getByLabelText(etiqueta));
  await usuario.type(screen.getByLabelText(etiqueta), valor);
}

function lineas() {
  return within(screen.getByRole('list', { name: 'Líneas de la salida' })).getAllByRole('listitem');
}

describe('PaginaMovimientos: registrar salida', function () {
  beforeEach(function () {
    localStorage.clear();
    listarProductosSimulado.mockReset();
    obtenerProductoSimulado.mockReset();
    registrarSalidaSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue([aResumen(ESCOBA), aResumen(TOALLA)]);
    obtenerProductoSimulado.mockImplementation(function (id) {
      return Promise.resolve(id === ESCOBA.id ? ESCOBA : TOALLA);
    });
  });

  it('agrega líneas con el disponible y cantidad 1', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);

    expect(screen.getByRole('tab', { name: 'Registrar salida' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await agregarEscobaYToallaBlanca(usuario);

    expect(lineas()).toHaveLength(2);
    expect(
      normalizar(screen.getByRole('listitem', { name: 'Escoba plástica' }).textContent),
    ).toContain('Disponible40');
    expect(
      normalizar(screen.getByRole('listitem', { name: 'Toalla de baño (Blanca)' }).textContent),
    ).toContain('Disponible20');
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('1');
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveAttribute(
      'inputmode',
      'numeric',
    );
  });

  it('una sugerencia llena el motivo', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);

    await usuario.click(screen.getByRole('button', { name: 'Consumo interno' }));

    expect(screen.getByLabelText('Motivo')).toHaveValue('Consumo interno');
  });

  it.each(['', 'ab'])('el motivo "%s" impide enviar', async function (motivo: string) {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    if (motivo) {
      await usuario.type(screen.getByLabelText('Motivo'), motivo);
    }

    await usuario.click(screen.getByRole('button', { name: 'Registrar salida' }));

    expect(screen.getByText('Escribe un motivo de al menos 3 caracteres')).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo')).toHaveAttribute('aria-invalid', 'true');
    expect(registrarSalidaSimulado).not.toHaveBeenCalled();
  });

  it('una cantidad 0 impide enviar', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await escribir(usuario, 'Cantidad de Escoba plástica', '0');
    await usuario.type(screen.getByLabelText('Motivo'), 'Pérdida');

    await usuario.click(screen.getByRole('button', { name: 'Registrar salida' }));

    expect(screen.getByText('Escribe un número entero mayor o igual a 1')).toBeInTheDocument();
    expect(registrarSalidaSimulado).not.toHaveBeenCalled();
  });

  it('el resumen calcula líneas, unidades y valor al costo', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarEscobaYToallaBlanca(usuario);

    await escribir(usuario, 'Cantidad de Escoba plástica', '2');
    await escribir(usuario, 'Cantidad de Toalla de baño (Blanca)', '3');

    const resumen = normalizar(screen.getByLabelText('Resumen de la salida').textContent);
    expect(resumen).toContain('Líneas2');
    expect(resumen).toContain('Unidades5');
    expect(resumen).toContain('Valor al costo');
    expect(resumen).toContain('$ 55.000');
  });

  it('envía cantidades positivas y el motivo, muestra el resultado con −N y permite registrar otra', async function () {
    registrarSalidaSimulado.mockResolvedValue(REGISTRADOS);
    const usuario = userEvent.setup();
    const { invalidar } = renderizarMovimientos(RUTA);
    await agregarEscobaYToallaBlanca(usuario);

    await escribir(usuario, 'Cantidad de Escoba plástica', '5');
    await escribir(usuario, 'Cantidad de Toalla de baño (Blanca)', '3');
    await usuario.click(screen.getByRole('button', { name: 'Producto dañado' }));
    await usuario.click(screen.getByRole('button', { name: 'Registrar salida' }));

    expect(await screen.findByRole('heading', { name: 'Salida registrada' })).toBeInTheDocument();
    expect(registrarSalidaSimulado).toHaveBeenCalledWith({
      lineas: [
        { varianteId: 1, cantidad: 5 },
        { varianteId: 7, cantidad: 3 },
      ],
      motivo: 'Producto dañado',
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    const resultado = normalizar(
      screen.getByRole('region', { name: 'Salida registrada' }).textContent,
    );
    expect(resultado).toContain('−5 unidades · stock 35');
    expect(resultado).toContain('Toalla de baño (Blanca)');
    expect(resultado).toContain('−3 unidades · stock 22');
    expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Registrar otra salida' }));

    expect(screen.queryByRole('list', { name: 'Líneas de la salida' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Motivo')).toHaveValue('');
  });

  it('un error de stock del servidor se muestra y conserva las líneas', async function () {
    registrarSalidaSimulado.mockRejectedValue(
      new ErrorApi(400, ['No hay stock suficiente de Escoba plástica: quedan 40']),
    );
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarEscobaYToallaBlanca(usuario);
    await escribir(usuario, 'Cantidad de Escoba plástica', '100');
    await usuario.type(screen.getByLabelText('Motivo'), 'Pérdida');

    await usuario.click(screen.getByRole('button', { name: 'Registrar salida' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hay stock suficiente de Escoba plástica: quedan 40',
    );
    expect(lineas()).toHaveLength(2);
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('100');
    expect(screen.getByLabelText('Motivo')).toHaveValue('Pérdida');
  });

  it('guarda su propio borrador y lo restaura al volver a montar', async function () {
    const usuario = userEvent.setup();
    const primera = renderizarMovimientos(RUTA);
    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await usuario.type(screen.getByLabelText('Motivo'), 'Muestra');
    await waitFor(function () {
      expect(localStorage.getItem(CLAVE_BORRADOR)).toContain('Muestra');
    });
    expect(localStorage.getItem('almacenity.borrador.entrada')).toBeNull();
    primera.unmount();

    renderizarMovimientos(RUTA);

    expect(lineas()).toHaveLength(1);
    expect(screen.getByLabelText('Motivo')).toHaveValue('Muestra');
  });
});
