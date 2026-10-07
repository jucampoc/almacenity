import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { MovimientoRegistrado } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { listarProductos, obtenerProducto, registrarEntrada } from '../../api/inventario';
import { aResumen, ESCOBA, TOALLA } from '../../pruebas/inventario';
import { renderizarMovimientos } from '../../pruebas/movimientos';
import { PaginaMovimientos } from './PaginaMovimientos';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    obtenerProducto: vi.fn(),
    registrarEntrada: vi.fn(),
  };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const obtenerProductoSimulado = vi.mocked(obtenerProducto);
const registrarEntradaSimulado = vi.mocked(registrarEntrada);
const CLAVE_BORRADOR = 'almacenity.borrador.entrada';

function renderizar() {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter([{ path: '/movimientos', Component: PaginaMovimientos }], {
    initialEntries: ['/movimientos'],
  });
  const resultado = render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return { ...resultado, invalidar };
}

async function agregar(
  usuario: ReturnType<typeof userEvent.setup>,
  busqueda: string,
  nombre: RegExp,
) {
  const campo = screen.getByLabelText('Agregar producto');
  await usuario.type(campo, busqueda);
  const resultados = await screen.findByRole('list', { name: 'Resultados de la búsqueda' });
  await usuario.click(within(resultados).getByRole('button', { name: nombre }));
}

async function agregarEscobaYToallaAzul(usuario: ReturnType<typeof userEvent.setup>) {
  await agregar(usuario, 'esc', /Escoba plástica/);
  await screen.findByRole('listitem', { name: 'Escoba plástica' });
  await agregar(usuario, 'toa', /Toalla de baño/);
  await usuario.click(await screen.findByRole('button', { name: /Azul/ }));
  await screen.findByRole('listitem', { name: 'Toalla de baño (Azul)' });
}

function lineas() {
  return within(screen.getByRole('list', { name: 'Líneas de la entrada' })).getAllByRole(
    'listitem',
  );
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

const REGISTRADOS: MovimientoRegistrado[] = [
  {
    id: 61,
    varianteId: 1,
    producto: { id: 1, codigo: 'P-001', nombre: 'Escoba plástica' },
    variante: 'Única',
    tipo: 'entrada',
    cantidad: 20,
    costoUnitario: 6800,
    stockResultante: 60,
    costoPromedioResultante: 6600,
    fecha: '2026-10-07T03:52:37.134Z',
  },
  {
    id: 62,
    varianteId: 8,
    producto: { id: 7, codigo: 'P-007', nombre: 'Toalla de baño' },
    variante: 'Azul',
    tipo: 'entrada',
    cantidad: 10,
    costoUnitario: 14500.5,
    stockResultante: 12,
    costoPromedioResultante: 14417.08,
    fecha: '2026-10-07T03:52:37.136Z',
  },
];

describe('PaginaMovimientos: registrar entrada', function () {
  beforeEach(function () {
    localStorage.clear();
    listarProductosSimulado.mockReset();
    obtenerProductoSimulado.mockReset();
    registrarEntradaSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue([aResumen(ESCOBA), aResumen(TOALLA)]);
    obtenerProductoSimulado.mockImplementation(function (id) {
      return Promise.resolve(id === ESCOBA.id ? ESCOBA : TOALLA);
    });
  });

  it('muestra la pestaña Registrar entrada seleccionada', function () {
    renderizar();

    expect(screen.getByRole('heading', { name: 'Entradas y salidas' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Registrar entrada' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Registrar entrada' })).toBeDisabled();
  });

  it('agrega dos variantes con el costo promedio precargado', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await agregarEscobaYToallaAzul(usuario);

    expect(lineas()).toHaveLength(2);
    expect(screen.getByLabelText('Costo unitario de Escoba plástica')).toHaveValue('6.500');
    expect(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)')).toHaveValue('14.000');
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('1');
  });

  it('una variante repetida no se duplica, avisa y lleva el foco a su cantidad', async function () {
    const usuario = userEvent.setup();
    renderizar();

    await agregar(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await agregar(usuario, 'esc', /Escoba plástica/);

    expect(await screen.findByText('Escoba plástica: ya está en la lista')).toBeInTheDocument();
    expect(lineas()).toHaveLength(1);
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveFocus();
  });

  it('quita una línea', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await agregarEscobaYToallaAzul(usuario);

    await usuario.click(screen.getByRole('button', { name: 'Quitar Escoba plástica' }));

    expect(lineas()).toHaveLength(1);
    expect(screen.queryByRole('listitem', { name: 'Escoba plástica' })).not.toBeInTheDocument();
  });

  it('el resumen calcula unidades y valor total', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await agregarEscobaYToallaAzul(usuario);

    await usuario.clear(screen.getByLabelText('Cantidad de Escoba plástica'));
    await usuario.type(screen.getByLabelText('Cantidad de Escoba plástica'), '20');
    await usuario.clear(screen.getByLabelText('Cantidad de Toalla de baño (Azul)'));
    await usuario.type(screen.getByLabelText('Cantidad de Toalla de baño (Azul)'), '10');
    await usuario.clear(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'));
    await usuario.type(
      screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'),
      '14.500,5',
    );

    const resumen = screen.getByLabelText('Resumen de la entrada');
    expect(normalizar(resumen.textContent)).toContain('Líneas2');
    expect(normalizar(resumen.textContent)).toContain('Unidades30');
    expect(normalizar(resumen.textContent)).toContain('$ 275.005');
  });

  it('una cantidad 0 o un costo inválido muestran el error y no envían', async function () {
    const usuario = userEvent.setup();
    renderizar();
    await agregarEscobaYToallaAzul(usuario);

    await usuario.clear(screen.getByLabelText('Cantidad de Escoba plástica'));
    await usuario.type(screen.getByLabelText('Cantidad de Escoba plástica'), '0');
    await usuario.clear(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'));
    await usuario.type(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'), '14.50');
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(screen.getByText('Escribe un número entero mayor o igual a 1')).toBeInTheDocument();
    expect(
      screen.getByText('Escribe un costo válido, por ejemplo 14.500 o 14.500,50'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(registrarEntradaSimulado).not.toHaveBeenCalled();
  });

  it('envía las líneas interpretadas y la nota, muestra el resumen y permite registrar otra', async function () {
    registrarEntradaSimulado.mockResolvedValue(REGISTRADOS);
    const usuario = userEvent.setup();
    const { invalidar } = renderizar();
    await agregarEscobaYToallaAzul(usuario);

    await usuario.clear(screen.getByLabelText('Cantidad de Escoba plástica'));
    await usuario.type(screen.getByLabelText('Cantidad de Escoba plástica'), '20');
    await usuario.clear(screen.getByLabelText('Costo unitario de Escoba plástica'));
    await usuario.type(screen.getByLabelText('Costo unitario de Escoba plástica'), '6.800');
    await usuario.clear(screen.getByLabelText('Cantidad de Toalla de baño (Azul)'));
    await usuario.type(screen.getByLabelText('Cantidad de Toalla de baño (Azul)'), '10');
    await usuario.clear(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'));
    await usuario.type(
      screen.getByLabelText('Costo unitario de Toalla de baño (Azul)'),
      '14.500,5',
    );
    await usuario.type(screen.getByLabelText('Nota (opcional)'), 'Factura 4521');
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByRole('heading', { name: 'Entrada registrada' })).toBeInTheDocument();
    expect(registrarEntradaSimulado).toHaveBeenCalledWith({
      lineas: [
        { varianteId: 1, cantidad: 20, costoUnitario: 6800 },
        { varianteId: 8, cantidad: 10, costoUnitario: 14500.5 },
      ],
      nota: 'Factura 4521',
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    const resumen = screen.getByRole('region', { name: 'Entrada registrada' });
    expect(normalizar(resumen.textContent)).toContain('Toalla de baño (Azul)');
    expect(normalizar(resumen.textContent)).toContain('stock 12');
    expect(normalizar(resumen.textContent)).toContain('$ 14.417,08');
    expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Registrar otra entrada' }));

    expect(screen.queryByRole('list', { name: 'Líneas de la entrada' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Registrar entrada' })).toBeDisabled();
  });

  it('un error de la api conserva las líneas', async function () {
    registrarEntradaSimulado.mockRejectedValue(
      new ErrorApi(400, ['El producto Escoba plástica está inactivo']),
    );
    const usuario = userEvent.setup();
    renderizar();
    await agregarEscobaYToallaAzul(usuario);

    await usuario.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El producto Escoba plástica está inactivo',
    );
    expect(lineas()).toHaveLength(2);
  });

  it('el borrador se restaura al volver a montar la página y se descarta con confirmación', async function () {
    const usuario = userEvent.setup();
    const primera = renderizar();
    await agregarEscobaYToallaAzul(usuario);
    await usuario.type(screen.getByLabelText('Nota (opcional)'), 'Pendiente');
    await waitFor(function () {
      expect(localStorage.getItem(CLAVE_BORRADOR)).toContain('Pendiente');
    });
    primera.unmount();

    renderizar();

    expect(lineas()).toHaveLength(2);
    expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Pendiente');

    await usuario.click(screen.getByRole('button', { name: 'Descartar borrador' }));
    const confirmacion = screen.getByRole('alertdialog');
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));
    expect(lineas()).toHaveLength(2);

    await usuario.click(screen.getByRole('button', { name: 'Descartar borrador' }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar descarte' }));

    expect(screen.queryByRole('list', { name: 'Líneas de la entrada' })).not.toBeInTheDocument();
    expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();
  });

  it('el borrador se borra al registrar con éxito', async function () {
    registrarEntradaSimulado.mockResolvedValue(REGISTRADOS.slice(0, 1));
    const usuario = userEvent.setup();
    renderizar();
    await agregar(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    expect(localStorage.getItem(CLAVE_BORRADOR)).not.toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    await screen.findByRole('heading', { name: 'Entrada registrada' });
    expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();
  });
});

describe('PaginaMovimientos: pestañas', function () {
  beforeEach(function () {
    localStorage.clear();
    listarProductosSimulado.mockReset();
    obtenerProductoSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue([aResumen(ESCOBA), aResumen(TOALLA)]);
    obtenerProductoSimulado.mockImplementation(function (id) {
      return Promise.resolve(id === ESCOBA.id ? ESCOBA : TOALLA);
    });
  });

  it('cambiar de pestaña actualiza ?tipo= y cada formulario conserva su propio borrador', async function () {
    const usuario = userEvent.setup();
    const { enrutador } = renderizarMovimientos('/movimientos');

    await agregar(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await usuario.type(screen.getByLabelText('Nota (opcional)'), 'Factura 1');

    await usuario.click(screen.getByRole('tab', { name: 'Registrar salida' }));

    expect(enrutador.state.location.search).toBe('?tipo=salida');
    expect(screen.getByRole('tab', { name: 'Registrar salida' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('list', { name: 'Líneas de la salida' })).not.toBeInTheDocument();
    await agregar(usuario, 'toa', /Toalla de baño/);
    await usuario.click(await screen.findByRole('button', { name: /Blanca/ }));
    await screen.findByRole('listitem', { name: 'Toalla de baño (Blanca)' });
    await usuario.click(screen.getByRole('button', { name: 'Pérdida' }));

    await usuario.click(screen.getByRole('tab', { name: 'Ajuste' }));

    expect(enrutador.state.location.search).toBe('?tipo=ajuste');
    expect(screen.queryByRole('list', { name: 'Líneas del ajuste' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('tab', { name: 'Registrar entrada' }));

    expect(enrutador.state.location.search).toBe('?tipo=entrada');
    expect(lineas()).toHaveLength(1);
    expect(screen.getByRole('listitem', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Factura 1');

    await usuario.click(screen.getByRole('tab', { name: 'Registrar salida' }));

    expect(screen.getByRole('listitem', { name: 'Toalla de baño (Blanca)' })).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo')).toHaveValue('Pérdida');
    expect(localStorage.getItem('almacenity.borrador.entrada')).toContain('Factura 1');
    expect(localStorage.getItem('almacenity.borrador.salida')).toContain('Pérdida');
    expect(localStorage.getItem('almacenity.borrador.ajuste')).toBeNull();
  });
});
