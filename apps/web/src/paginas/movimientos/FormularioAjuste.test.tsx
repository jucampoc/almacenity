import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MovimientoRegistrado } from '@almacenity/tipos';
import { listarProductos, obtenerProducto, registrarAjuste } from '../../api/inventario';
import { aResumen, CANASTA, ESCOBA, TOALLA } from '../../pruebas/inventario';
import { agregarProducto, normalizar, renderizarMovimientos } from '../../pruebas/movimientos';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    obtenerProducto: vi.fn(),
    registrarAjuste: vi.fn(),
  };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const obtenerProductoSimulado = vi.mocked(obtenerProducto);
const registrarAjusteSimulado = vi.mocked(registrarAjuste);
const RUTA = '/movimientos?tipo=ajuste';
const PRODUCTOS = [ESCOBA, TOALLA, CANASTA];

const REGISTRADOS: MovimientoRegistrado[] = [
  {
    id: 68,
    varianteId: 1,
    producto: { id: 1, codigo: 'P-001', nombre: 'Escoba plástica' },
    variante: 'Única',
    tipo: 'ajuste',
    cantidad: -3,
    costoUnitario: 6500,
    stockResultante: 37,
    costoPromedioResultante: 6500,
    fecha: '2026-10-07T04:20:00.000Z',
  },
  {
    id: 69,
    varianteId: 8,
    producto: { id: 7, codigo: 'P-007', nombre: 'Toalla de baño' },
    variante: 'Azul',
    tipo: 'ajuste',
    cantidad: 3,
    costoUnitario: 14000,
    stockResultante: 5,
    costoPromedioResultante: 14000,
    fecha: '2026-10-07T04:20:00.001Z',
  },
];

async function agregarEscobaYToallaAzul(usuario: ReturnType<typeof userEvent.setup>) {
  await agregarProducto(usuario, 'esc', /Escoba plástica/);
  await screen.findByRole('listitem', { name: 'Escoba plástica' });
  await agregarProducto(usuario, 'toa', /Toalla de baño/, /Azul/);
  await screen.findByRole('listitem', { name: 'Toalla de baño (Azul)' });
}

async function escribir(
  usuario: ReturnType<typeof userEvent.setup>,
  etiqueta: string,
  valor: string,
) {
  await usuario.clear(screen.getByLabelText(etiqueta));
  await usuario.type(screen.getByLabelText(etiqueta), valor);
}

describe('PaginaMovimientos: ajuste', function () {
  beforeEach(function () {
    localStorage.clear();
    listarProductosSimulado.mockReset();
    obtenerProductoSimulado.mockReset();
    registrarAjusteSimulado.mockReset();
    listarProductosSimulado.mockResolvedValue(PRODUCTOS.map(aResumen));
    obtenerProductoSimulado.mockImplementation(function (id) {
      return Promise.resolve(
        PRODUCTOS.find(function (producto) {
          return producto.id === id;
        }) as typeof ESCOBA,
      );
    });
  });

  it('agrega la línea con el stock en sistema, el contado vacío y la nota de recálculo', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);

    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    const linea = await screen.findByRole('listitem', { name: 'Escoba plástica' });

    expect(normalizar(linea.textContent)).toContain('En sistema40');
    expect(screen.getByLabelText('Contado de Escoba plástica')).toHaveValue('');
    expect(screen.getByLabelText('Contado de Escoba plástica')).toHaveAttribute(
      'inputmode',
      'numeric',
    );
    expect(
      screen.getByText(
        'El sistema recalcula la diferencia al guardar con el stock de ese momento.',
      ),
    ).toBeInTheDocument();
  });

  it('calcula la diferencia en vivo con su color y texto', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    const diferencia = screen.getByLabelText('Diferencia de Escoba plástica');

    await escribir(usuario, 'Contado de Escoba plástica', '43');
    expect(within(diferencia).getByText('+3')).toHaveClass('text-exito-texto');

    await escribir(usuario, 'Contado de Escoba plástica', '37');
    expect(within(diferencia).getByText('−3')).toHaveClass('text-error-texto');

    await escribir(usuario, 'Contado de Escoba plástica', '40');
    expect(within(diferencia).getByText('Sin diferencia')).toHaveClass('text-texto-suave');
  });

  it('un contado vacío y una diferencia 0 muestran su error y no envían', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarEscobaYToallaAzul(usuario);
    await escribir(usuario, 'Contado de Toalla de baño (Azul)', '2');
    await usuario.click(screen.getByRole('button', { name: 'Conteo físico' }));

    await usuario.click(screen.getByRole('button', { name: 'Registrar ajuste' }));

    expect(screen.getByText('Escribe un número entero mayor o igual a 0')).toBeInTheDocument();
    expect(screen.getByText('Sin diferencia: quita esta línea')).toBeInTheDocument();
    expect(screen.getByLabelText('Contado de Escoba plástica')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(registrarAjusteSimulado).not.toHaveBeenCalled();
  });

  it('un motivo corto impide enviar', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);
    await agregarProducto(usuario, 'esc', /Escoba plástica/);
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    await escribir(usuario, 'Contado de Escoba plástica', '37');
    await usuario.type(screen.getByLabelText('Motivo'), 'ab');

    await usuario.click(screen.getByRole('button', { name: 'Registrar ajuste' }));

    expect(screen.getByText('Escribe un motivo de al menos 3 caracteres')).toBeInTheDocument();
    expect(registrarAjusteSimulado).not.toHaveBeenCalled();
  });

  it('envía stockContado y el motivo, y muestra el resultado con +N y −N', async function () {
    registrarAjusteSimulado.mockResolvedValue(REGISTRADOS);
    const usuario = userEvent.setup();
    const { invalidar } = renderizarMovimientos(RUTA);
    await agregarEscobaYToallaAzul(usuario);

    await escribir(usuario, 'Contado de Escoba plástica', '37');
    await escribir(usuario, 'Contado de Toalla de baño (Azul)', '5');
    await usuario.click(screen.getByRole('button', { name: 'Conteo físico' }));
    expect(screen.getByLabelText('Motivo')).toHaveValue('Conteo físico');
    await usuario.click(screen.getByRole('button', { name: 'Registrar ajuste' }));

    expect(await screen.findByRole('heading', { name: 'Ajuste registrado' })).toBeInTheDocument();
    expect(registrarAjusteSimulado).toHaveBeenCalledWith({
      lineas: [
        { varianteId: 1, stockContado: 37 },
        { varianteId: 8, stockContado: 5 },
      ],
      motivo: 'Conteo físico',
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    const resultado = normalizar(
      screen.getByRole('region', { name: 'Ajuste registrado' }).textContent,
    );
    expect(resultado).toContain('−3 unidades · stock 37');
    expect(resultado).toContain('+3 unidades · stock 5');
    expect(localStorage.getItem('almacenity.borrador.ajuste')).toBeNull();

    await usuario.click(screen.getByRole('button', { name: 'Registrar otro ajuste' }));

    expect(screen.queryByRole('list', { name: 'Líneas del ajuste' })).not.toBeInTheDocument();
  });

  it('el buscador incluye inactivos y la línea inactiva muestra su etiqueta y su ayuda', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);

    await usuario.type(screen.getByLabelText('Agregar producto'), 'can');
    const resultados = await screen.findByRole('list', { name: 'Resultados de la búsqueda' });
    await waitFor(function () {
      expect(listarProductosSimulado).toHaveBeenCalledWith({ busqueda: 'can' });
    });
    const canasta = within(resultados).getByRole('button', { name: /Canasta organizadora/ });
    expect(canasta).toHaveTextContent('Inactivo');
    await usuario.click(canasta);

    const linea = await screen.findByRole('listitem', { name: 'Canasta organizadora' });
    expect(within(linea).getByText('Inactivo')).toBeInTheDocument();
    expect(within(linea).getByText('Solo se puede ajustar a 0')).toBeInTheDocument();
  });

  it('muestra las variantes inactivas marcadas', async function () {
    const usuario = userEvent.setup();
    renderizarMovimientos(RUTA);

    await usuario.type(screen.getByLabelText('Agregar producto'), 'toa');
    await usuario.click(await screen.findByRole('button', { name: /Toalla de baño/ }));
    const variantes = await screen.findByRole('list', { name: 'Variantes de Toalla de baño' });

    expect(within(variantes).getByRole('button', { name: /Gris/ })).toHaveTextContent('Inactivo');
    expect(within(variantes).getByRole('button', { name: /Azul/ })).not.toHaveTextContent(
      'Inactivo',
    );
  });
});
