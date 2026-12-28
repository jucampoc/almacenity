import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AlertaStock } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { actualizarVariante, listarAlertas, listarCategorias } from '../../api/inventario';
import { PaginaMovimientos } from '../movimientos/PaginaMovimientos';
import { PaginaAlertas } from './PaginaAlertas';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { varianteDeEtiqueta } from '../../pruebas/consultas';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarAlertas: vi.fn(),
    listarCategorias: vi.fn(),
    actualizarVariante: vi.fn(),
  };
});

const listarAlertasSimulado = vi.mocked(listarAlertas);
const actualizarVarianteSimulado = vi.mocked(actualizarVariante);
const CLAVE_BORRADOR = 'almacenity.borrador.entrada';

function crearAlerta(cambios: Partial<AlertaStock>): AlertaStock {
  return {
    varianteId: 2,
    producto: {
      id: 2,
      codigo: 'P-002',
      nombre: 'Trapero de algodón',
      fotoPrincipal: null,
      ubicacion: { id: 1, cuarto: 'Cuarto 1', caja: 'Caja 1' },
      categoria: crearCategoriaDePrueba(1, 'Aseo'),
    },
    variante: null,
    stockActual: 3,
    stockReservado: 0,
    stockDisponible: 3,
    stockMinimo: 8,
    faltante: 5,
    agotado: false,
    costoPromedio: 7000,
    valorReposicion: 35000,
    ...cambios,
  };
}

const TRAPERO = crearAlerta({});
const TOALLA_AZUL = crearAlerta({
  varianteId: 8,
  producto: {
    id: 7,
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    fotoPrincipal: null,
    ubicacion: null,
    categoria: crearCategoriaDePrueba(3, 'Hogar'),
  },
  variante: 'Azul',
  stockActual: 4,
  stockReservado: 2,
  stockDisponible: 2,
  stockMinimo: 5,
  faltante: 3,
  costoPromedio: 14000.5,
  valorReposicion: 42001.5,
});
const OLLA_AGOTADA = crearAlerta({
  varianteId: 3,
  producto: {
    id: 3,
    codigo: 'P-003',
    nombre: 'Olla de aluminio 20 cm',
    fotoPrincipal: null,
    ubicacion: null,
    categoria: { id: 2, nombre: 'Cocina' },
  },
  stockActual: 0,
  stockDisponible: 0,
  stockMinimo: 5,
  faltante: 5,
  agotado: true,
  costoPromedio: 28000,
  valorReposicion: 140000,
});

function renderizar(ruta = '/alertas-stock') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  const enrutador = createMemoryRouter(
    [
      { path: '/alertas-stock', Component: PaginaAlertas },
      { path: '/movimientos', Component: PaginaMovimientos },
    ],
    { initialEntries: [ruta] },
  );
  const resultado = render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return { ...resultado, enrutador, invalidar };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function lineasEntrada() {
  return within(screen.getByRole('list', { name: 'Líneas de la entrada' })).getAllByRole(
    'listitem',
  );
}

describe('PaginaAlertas', function () {
  beforeEach(function () {
    localStorage.clear();
    listarAlertasSimulado.mockReset();
    actualizarVarianteSimulado.mockReset();
    listarAlertasSimulado.mockResolvedValue([OLLA_AGOTADA, TRAPERO, TOALLA_AZUL]);
    vi.mocked(listarCategorias).mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  it('muestra cada alerta con su etiqueta, barra, faltante y costo de reponer', async function () {
    renderizar();

    const olla = await screen.findByRole('listitem', { name: 'Olla de aluminio 20 cm' });
    expect(varianteDeEtiqueta(within(olla).getByText('Agotado'))).toBe('red');
    const trapero = screen.getByRole('listitem', { name: 'Trapero de algodón' });
    expect(varianteDeEtiqueta(within(trapero).getByText('Bajo mínimo'))).toBe('orange');
    const barra = within(trapero).getByRole('progressbar', {
      name: 'Disponible de Trapero de algodón',
    });
    expect(barra).toHaveAttribute('aria-valuenow', '3');
    expect(barra).toHaveAttribute('aria-valuemin', '0');
    expect(barra).toHaveAttribute('aria-valuemax', '8');
    const texto = normalizar(trapero.textContent);
    expect(texto).toContain('Disponible 3 de 8');
    expect(texto).toContain('Faltan 5');
    expect(texto).toContain('Reponer cuesta aprox. $ 35.000');
    expect(texto).toContain('P-002 · Cuarto 1 · Caja 1');
    expect(texto).not.toContain('reservadas para pedidos');

    const toalla = screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    expect(normalizar(toalla.textContent)).toContain('Azul');
    expect(normalizar(toalla.textContent)).toContain('2 reservadas para pedidos');
    expect(normalizar(toalla.textContent)).toContain('Sin ubicación');
  });

  it('el encabezado cuenta alertas y agotadas y suma el valor de reposición', async function () {
    renderizar();

    expect(
      await screen.findByText(/3 alertas · 1 agotada · Reponer todo cuesta aprox\./),
    ).toHaveTextContent('$ 217.001,5');
  });

  it('los filtros se leen de la URL y la búsqueda espera 300 ms', async function () {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { enrutador } = renderizar('/alertas-stock?categoria=3');

    await waitFor(function () {
      expect(listarAlertasSimulado).toHaveBeenCalledWith({ categoriaId: 3 });
    });
    expect(await screen.findByLabelText('Categoría')).toHaveValue('3');

    await usuario.type(screen.getByLabelText('Buscar'), 'toa');
    expect(listarAlertasSimulado).not.toHaveBeenCalledWith({ categoriaId: 3, busqueda: 'toa' });
    await act(async function () {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(function () {
      expect(listarAlertasSimulado).toHaveBeenCalledWith({ categoriaId: 3, busqueda: 'toa' });
    });
    expect(enrutador.state.location.search).toBe('?categoria=3&busqueda=toa');

    await usuario.selectOptions(screen.getByLabelText('Categoría'), '');
    expect(enrutador.state.location.search).toBe('?busqueda=toa');
  });

  it('editar el mínimo llama a la api, invalida, avisa y la alerta resuelta desaparece', async function () {
    actualizarVarianteSimulado.mockResolvedValue({
      id: 2,
      nombre: 'Única',
      codigo: null,
      stockActual: 3,
      stockReservado: 0,
      stockDisponible: 3,
      stockMinimo: 3,
      costoPromedio: 7000,
      activo: true,
    });
    const usuario = userEvent.setup();
    const { invalidar } = renderizar();
    const trapero = await screen.findByRole('listitem', { name: 'Trapero de algodón' });

    await usuario.click(
      within(trapero).getByRole('button', { name: 'Editar mínimo de Trapero de algodón' }),
    );
    const campo = screen.getByLabelText('Stock mínimo de Trapero de algodón');
    expect(campo).toHaveValue('8');
    await usuario.clear(campo);
    await usuario.type(campo, 'x');
    await usuario.click(within(trapero).getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText('Escribe un número entero mayor o igual a 0')).toBeInTheDocument();
    expect(actualizarVarianteSimulado).not.toHaveBeenCalled();

    listarAlertasSimulado.mockResolvedValue([OLLA_AGOTADA, TOALLA_AZUL]);
    await usuario.clear(campo);
    await usuario.type(campo, '3');
    await usuario.click(within(trapero).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Mínimo actualizado')).toBeInTheDocument();
    expect(actualizarVarianteSimulado).toHaveBeenCalledWith(2, { stockMinimo: 3 });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'alertas'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['inventario', 'productos'] });
    await waitFor(function () {
      expect(
        screen.queryByRole('listitem', { name: 'Trapero de algodón' }),
      ).not.toBeInTheDocument();
    });
  });

  it('sin alertas muestra el estado vacío y no ofrece reponer todo', async function () {
    listarAlertasSimulado.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText('No hay productos bajo el stock mínimo')).toBeInTheDocument();
    expect(screen.getByText(/0 alertas · 0 agotadas/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reponer todo' })).not.toBeInTheDocument();
  });

  it('un error permite reintentar', async function () {
    listarAlertasSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('listitem', { name: 'Trapero de algodón' })).toBeInTheDocument();
  });
});

describe('Reponer desde las alertas', function () {
  beforeEach(function () {
    localStorage.clear();
    listarAlertasSimulado.mockReset();
    listarAlertasSimulado.mockResolvedValue([OLLA_AGOTADA, TRAPERO, TOALLA_AZUL]);
    vi.mocked(listarCategorias).mockResolvedValue([]);
  });

  it('Reponer navega a la entrada con la variante y la cantidad sugerida', async function () {
    const usuario = userEvent.setup();
    const { enrutador } = renderizar();

    await usuario.click(
      await screen.findByRole('button', { name: 'Reponer Toalla de baño (Azul)' }),
    );

    expect(await screen.findByRole('tab', { name: 'Registrar entrada' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(enrutador.state.location.pathname).toBe('/movimientos');
    expect(enrutador.state.location.search).toBe('?tipo=entrada');
    expect(lineasEntrada()).toHaveLength(1);
    expect(screen.getByLabelText('Cantidad de Toalla de baño (Azul)')).toHaveValue('3');
    expect(screen.getByLabelText('Costo unitario de Toalla de baño (Azul)')).toHaveValue(
      '14.000,5',
    );
    await waitFor(function () {
      expect(enrutador.state.location.state).toBeNull();
    });
  });

  it('Reponer todo agrega todas sin duplicar las del borrador y no las repite al recargar', async function () {
    localStorage.setItem(
      CLAVE_BORRADOR,
      JSON.stringify({
        lineas: [
          {
            varianteId: 2,
            producto: { id: 2, codigo: 'P-002', nombre: 'Trapero de algodón' },
            variante: null,
            stockActual: 3,
            cantidad: '10',
            costo: '7.200',
          },
        ],
        texto: 'Factura 88',
      }),
    );
    const usuario = userEvent.setup();
    const primera = renderizar();

    await usuario.click(await screen.findByRole('button', { name: 'Reponer todo' }));

    expect(await screen.findByText('1 producto ya estaba en la lista')).toBeInTheDocument();
    expect(lineasEntrada()).toHaveLength(3);
    expect(screen.getByLabelText('Cantidad de Trapero de algodón')).toHaveValue('10');
    expect(screen.getByLabelText('Costo unitario de Trapero de algodón')).toHaveValue('7.200');
    expect(screen.getByLabelText('Cantidad de Olla de aluminio 20 cm')).toHaveValue('5');
    expect(screen.getByLabelText('Cantidad de Toalla de baño (Azul)')).toHaveValue('3');
    expect(screen.getByLabelText('Nota (opcional)')).toHaveValue('Factura 88');
    await waitFor(function () {
      expect(primera.enrutador.state.location.state).toBeNull();
    });
    await waitFor(function () {
      expect(localStorage.getItem(CLAVE_BORRADOR)).toContain('Olla de aluminio 20 cm');
    });
    primera.unmount();

    renderizar('/movimientos?tipo=entrada');

    expect(lineasEntrada()).toHaveLength(3);
    expect(screen.queryByText(/ya estaba/)).not.toBeInTheDocument();
  });
});
