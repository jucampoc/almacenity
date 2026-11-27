import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { FiltroProductos, ProductoResumen, UbicacionConConteo } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  asignarUbicacion,
  listarProductos,
  listarUbicaciones,
  quitarUbicacion,
} from '../../api/inventario';
import { rutas } from '../../rutas/enrutador';
import { aResumen, CANASTA, ESCOBA, TOALLA } from '../../pruebas/inventario';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaUbicaciones } from './PaginaUbicaciones';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    listarUbicaciones: vi.fn(),
    asignarUbicacion: vi.fn(),
    quitarUbicacion: vi.fn(),
  };
});

const listarProductosSimulado = vi.mocked(listarProductos);
const listarUbicacionesSimulado = vi.mocked(listarUbicaciones);
const asignarUbicacionSimulado = vi.mocked(asignarUbicacion);
const quitarUbicacionSimulado = vi.mocked(quitarUbicacion);

const UBICACIONES: UbicacionConConteo[] = [
  { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1', productos: 2 },
  { id: 2, cuarto: 'Cuarto 1', caja: 'Caja 2', productos: 1 },
  { id: 5, cuarto: 'Cuarto 1', caja: 'Caja 10', productos: 0 },
  { id: 6, cuarto: 'cuarto 1', caja: 'Caja 3', productos: 0 },
  { id: 3, cuarto: 'Cuarto 2', caja: 'Caja 1', productos: 1 },
];

const CORTINA: ProductoResumen = {
  ...aResumen(ESCOBA),
  id: 6,
  codigo: 'P-006',
  nombre: 'Cortina de baño',
  ubicacion: null,
};
const CANASTA_SIN_UBICACION: ProductoResumen = { ...aResumen(CANASTA), activo: true };
const TOALLA_UBICADA: ProductoResumen = {
  ...aResumen(TOALLA),
  ubicacion: { id: 2, cuarto: 'Cuarto 1', caja: 'Caja 2' },
};

let sinUbicacion: ProductoResumen[];

const SESION_ENCARGADA = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});

function renderizar(ruta = '/ubicaciones') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter([{ path: '/ubicaciones', Component: PaginaUbicaciones }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={SESION_ENCARGADA}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return { enrutador, invalidar };
}

function sugerencias(etiqueta: string): string[] {
  const campo = screen.getByLabelText(etiqueta);
  const lista = document.getElementById(campo.getAttribute('list') as string) as HTMLElement;
  return Array.from(lista.querySelectorAll('option')).map(function (opcion) {
    return opcion.value;
  });
}

describe('PaginaUbicaciones', function () {
  beforeEach(function () {
    sessionStorage.clear();
    listarProductosSimulado.mockReset();
    listarUbicacionesSimulado.mockReset();
    asignarUbicacionSimulado.mockReset();
    quitarUbicacionSimulado.mockReset();
    sinUbicacion = [CORTINA, CANASTA_SIN_UBICACION];
    listarUbicacionesSimulado.mockResolvedValue(UBICACIONES);
    listarProductosSimulado.mockImplementation(function (filtro: FiltroProductos) {
      if (filtro.sinUbicacion) {
        return Promise.resolve(sinUbicacion);
      }
      if (filtro.ubicacionId === 2) {
        return Promise.resolve([TOALLA_UBICADA]);
      }
      if (filtro.ubicacionId !== undefined) {
        return Promise.resolve([]);
      }
      return Promise.resolve(filtro.busqueda === 'toa' ? [TOALLA_UBICADA] : []);
    });
    asignarUbicacionSimulado.mockImplementation(function (productoId, solicitud) {
      const producto = sinUbicacion.find(function (item) {
        return item.id === productoId;
      }) as ProductoResumen;
      sinUbicacion = sinUbicacion.filter(function (item) {
        return item.id !== productoId;
      });
      return Promise.resolve({
        ...producto,
        ubicacion: { id: 2, cuarto: solicitud.cuarto.trim(), caja: solicitud.caja.trim() },
      });
    });
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('la vista por defecto consulta los productos activos sin ubicación y muestra el contador', async function () {
    renderizar();

    expect(await screen.findByRole('tab', { name: 'Sin ubicación (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(listarProductosSimulado).toHaveBeenCalledWith({ activo: true, sinUbicacion: true });
    const lista = screen.getByRole('list', { name: 'Productos sin ubicación' });
    const cortina = within(lista).getByRole('listitem', { name: 'Cortina de baño' });
    expect(cortina).toHaveTextContent('P-006');
    expect(within(cortina).getByText('Sin ubicación')).toBeInTheDocument();
    expect(within(cortina).getByRole('img', { name: 'Cortina de baño sin foto' })).toHaveClass(
      'h-20',
      'w-20',
    );
    expect(within(cortina).getByRole('button', { name: 'Asignar ubicación' })).toBeInTheDocument();
  });

  it('sin productos pendientes muestra el estado vacío', async function () {
    sinUbicacion = [];
    renderizar();

    expect(await screen.findByText('Todos los productos tienen ubicación')).toBeInTheDocument();
  });

  it('un error de carga permite reintentar', async function () {
    listarProductosSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('listitem', { name: 'Cortina de baño' })).toBeInTheDocument();
  });

  it('asignar con cuarto y caja envía los valores, avisa, invalida y el producto sale de la lista', async function () {
    const usuario = userEvent.setup();
    const { invalidar } = renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });

    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));
    await usuario.type(screen.getByLabelText('Cuarto'), 'Cuarto 1');
    await usuario.type(screen.getByLabelText('Caja'), 'Caja 2');
    await usuario.click(screen.getByRole('button', { name: 'Guardar ubicación' }));

    expect(await screen.findByText('Producto ubicado en Cuarto 1 · Caja 2')).toBeInTheDocument();
    expect(asignarUbicacionSimulado).toHaveBeenCalledWith(6, {
      cuarto: 'Cuarto 1',
      caja: 'Caja 2',
    });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'ubicaciones'] });
    expect(screen.queryByRole('listitem', { name: 'Cortina de baño' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sin ubicación (1)' })).toBeInTheDocument();
  });

  it('cuarto o caja vacíos muestran el error y no envían', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });

    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));
    await usuario.type(screen.getByLabelText('Cuarto'), '   ');
    await usuario.click(screen.getByRole('button', { name: 'Guardar ubicación' }));

    expect(screen.getByText('Escribe el cuarto')).toBeInTheDocument();
    expect(screen.getByText('Escribe la caja')).toBeInTheDocument();
    expect(screen.getByLabelText('Cuarto')).toHaveAttribute('maxlength', '40');
    expect(asignarUbicacionSimulado).not.toHaveBeenCalled();
  });

  it('tras asignar, otro producto ofrece usar la última ubicación y un toque la asigna', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });
    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Cuarto'), 'Cuarto 1');
    await usuario.type(screen.getByLabelText('Caja'), 'Caja 2');
    await usuario.click(screen.getByRole('button', { name: 'Guardar ubicación' }));
    await screen.findByText('Producto ubicado en Cuarto 1 · Caja 2');
    expect(sessionStorage.getItem('almacenity.ultima-ubicacion')).toBe(
      JSON.stringify({ cuarto: 'Cuarto 1', caja: 'Caja 2' }),
    );

    const canasta = screen.getByRole('listitem', { name: 'Canasta organizadora' });
    await usuario.click(within(canasta).getByRole('button', { name: 'Asignar ubicación' }));
    await usuario.click(screen.getByRole('button', { name: 'Usar Cuarto 1 · Caja 2' }));

    await waitFor(function () {
      expect(asignarUbicacionSimulado).toHaveBeenLastCalledWith(5, {
        cuarto: 'Cuarto 1',
        caja: 'Caja 2',
      });
    });
    expect(await screen.findByText('Todos los productos tienen ubicación')).toBeInTheDocument();
  });

  it('las sugerencias de cuarto son únicas y las de caja dependen del cuarto escrito', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });
    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));

    await waitFor(function () {
      expect(sugerencias('Cuarto')).toEqual(['Cuarto 1', 'Cuarto 2']);
    });
    expect(sugerencias('Caja')).toEqual([]);

    await usuario.type(screen.getByLabelText('Cuarto'), 'cuarto  1');
    expect(sugerencias('Caja')).toEqual(['Caja 1', 'Caja 2', 'Caja 3', 'Caja 10']);

    await usuario.clear(screen.getByLabelText('Cuarto'));
    await usuario.type(screen.getByLabelText('Cuarto'), 'Cuarto 2');
    expect(sugerencias('Caja')).toEqual(['Caja 1']);
  });

  it('Cancelar cierra el panel sin cambios', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });
    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Cuarto')).not.toBeInTheDocument();
    expect(asignarUbicacionSimulado).not.toHaveBeenCalled();
  });

  it('"Por caja" agrupa por cuarto, abre una caja con su filtro en la URL y vuelve', async function () {
    const usuario = userEvent.setup();
    const { enrutador } = renderizar('/ubicaciones?vista=por-caja');

    const cuarto1 = await screen.findByRole('region', { name: 'Cuarto 1' });
    expect(
      within(cuarto1)
        .getAllByRole('button')
        .map(function (boton) {
          return boton.textContent;
        }),
    ).toEqual(['Caja 12 productos', 'Caja 21 producto', 'Caja 100 productos']);
    expect(screen.getByRole('region', { name: 'Cuarto 2' })).toHaveTextContent('Caja 1');

    await usuario.click(within(cuarto1).getByRole('button', { name: /Caja 2/ }));

    expect(enrutador.state.location.search).toBe('?vista=por-caja&caja=2');
    expect(await screen.findByRole('heading', { name: 'Cuarto 1 · Caja 2' })).toBeInTheDocument();
    expect(listarProductosSimulado).toHaveBeenCalledWith({ activo: true, ubicacionId: 2 });
    expect(await screen.findByRole('listitem', { name: 'Toalla de baño' })).toHaveTextContent(
      'Cuarto 1 · Caja 2',
    );

    await usuario.click(screen.getByRole('button', { name: 'Volver a las cajas' }));

    expect(enrutador.state.location.search).toBe('?vista=por-caja');
    expect(screen.getByRole('region', { name: 'Cuarto 1' })).toBeInTheDocument();
  });

  it('una caja sin productos muestra su estado vacío', async function () {
    renderizar('/ubicaciones?vista=por-caja&caja=5');

    expect(await screen.findByText('Esta caja está vacía')).toBeInTheDocument();
  });

  it('quitar ubicación pide confirmación y solo llama a la api al confirmar', async function () {
    quitarUbicacionSimulado.mockResolvedValue({ ...TOALLA_UBICADA, ubicacion: null });
    const usuario = userEvent.setup();
    renderizar('/ubicaciones?vista=por-caja&caja=2');
    const toalla = await screen.findByRole('listitem', { name: 'Toalla de baño' });

    await usuario.click(within(toalla).getByRole('button', { name: 'Cambiar ubicación' }));
    await usuario.click(screen.getByRole('button', { name: 'Quitar ubicación' }));
    const confirmacion = screen.getByRole('alertdialog');
    expect(confirmacion).toHaveTextContent('Toalla de baño quedará sin ubicación.');

    await usuario.click(within(confirmacion).getByRole('button', { name: 'No quitar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(quitarUbicacionSimulado).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: 'Quitar ubicación' }));
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByText('Ubicación quitada')).toBeInTheDocument();
    expect(quitarUbicacionSimulado).toHaveBeenCalledWith(TOALLA_UBICADA.id);
  });

  it('un error de la api se muestra en el panel', async function () {
    asignarUbicacionSimulado.mockRejectedValue(
      new ErrorApi(400, ['La caja debe tener entre 1 y 40 caracteres']),
    );
    const usuario = userEvent.setup();
    renderizar();
    const cortina = await screen.findByRole('listitem', { name: 'Cortina de baño' });
    await usuario.click(within(cortina).getByRole('button', { name: 'Asignar ubicación' }));
    await usuario.type(screen.getByLabelText('Cuarto'), 'Cuarto 1');
    await usuario.type(screen.getByLabelText('Caja'), 'Caja 2');

    await usuario.click(screen.getByRole('button', { name: 'Guardar ubicación' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La caja debe tener entre 1 y 40 caracteres',
    );
    expect(screen.getByLabelText('Cuarto')).toHaveValue('Cuarto 1');
  });

  it('"Buscar" consulta los productos activos solo después de la espera', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { enrutador } = renderizar();

    await usuario.click(screen.getByRole('tab', { name: /Buscar/ }));
    expect(enrutador.state.location.search).toBe('?vista=buscar');
    expect(screen.getByText('Escribe el nombre o el código de un producto.')).toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Buscar producto'), 'toa');
    expect(listarProductosSimulado).not.toHaveBeenCalledWith(
      expect.objectContaining({ busqueda: 'toa' }),
    );

    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(await screen.findByRole('listitem', { name: 'Toalla de baño' })).toBeInTheDocument();
    expect(listarProductosSimulado).toHaveBeenCalledWith({ activo: true, busqueda: 'toa' });
  });

  it('una búsqueda sin resultados lo indica', async function () {
    renderizar('/ubicaciones?vista=buscar&busqueda=zzz');

    expect(await screen.findByText('No hay productos que coincidan')).toBeInTheDocument();
  });
});

describe('Acceso a Ubicaciones por rol', function () {
  function entrarComo(usuario: UsuarioDePrueba) {
    const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const enrutador = createMemoryRouter(rutas, { initialEntries: ['/ubicaciones'] });
    render(
      <QueryClientProvider client={clienteConsultas}>
        <ContextoSesion value={crearSesion({ usuario })}>
          <RouterProvider router={enrutador} />
        </ContextoSesion>
      </QueryClientProvider>,
    );
    return enrutador;
  }

  beforeEach(function () {
    listarProductosSimulado.mockResolvedValue([]);
    listarUbicacionesSimulado.mockResolvedValue([]);
  });

  it.each([
    [{ id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' }],
    [{ id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' }],
  ] as [UsuarioDePrueba][])('%o entra a la sección', async function (usuario: UsuarioDePrueba) {
    const enrutador = entrarComo(usuario);

    expect(await screen.findByRole('heading', { name: 'Ubicaciones' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/ubicaciones');
  });

  it('el distribuidor termina en /sin-permiso', async function () {
    const enrutador = entrarComo({
      id: 4,
      nombre: 'Distribuidor',
      rolPredeterminado: 'distribuidor',
    });

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/sin-permiso');
  });
});
