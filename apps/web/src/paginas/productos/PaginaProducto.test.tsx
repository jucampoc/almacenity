import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ProductoDetalleConCostos } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  actualizarProducto,
  listarCategorias,
  listarPrecios,
  obtenerProducto,
} from '../../api/inventario';
import { obtenerPrecioMayorista } from '../../api/mayorista';
import { PaginaProducto } from './PaginaProducto';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    obtenerProducto: vi.fn(),
    actualizarProducto: vi.fn(),
    listarCategorias: vi.fn(),
    listarPrecios: vi.fn(),
  };
});

vi.mock('../../api/mayorista', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mayorista')>();
  return { ...original, obtenerPrecioMayorista: vi.fn() };
});

const obtenerProductoSimulado = vi.mocked(obtenerProducto);
const actualizarProductoSimulado = vi.mocked(actualizarProducto);
const listarCategoriasSimulado = vi.mocked(listarCategorias);

const VARIANTE = {
  id: 1,
  nombre: 'Única',
  codigo: null,
  stockActual: 3,
  stockReservado: 1,
  stockDisponible: 2,
  stockMinimo: 8,
  costoPromedio: 7000,
  activo: true,
};

function crearProducto(cambios: Partial<ProductoDetalleConCostos> = {}): ProductoDetalleConCostos {
  return {
    id: 2,
    codigo: 'P-002',
    nombre: 'Trapero de algodón',
    descripcion: null,
    precioProgramado: null,
    categoria: crearCategoriaDePrueba(1, 'Aseo'),
    ubicacion: null,
    precioVigente: 11000,
    descuentoPorcentaje: null,
    precioFinal: 11000,
    manejaVariantes: false,
    activo: true,
    stockDisponibleTotal: 2,
    bajoMinimo: true,
    fotoPrincipal: null,
    variantes: [VARIANTE],
    fotos: [],
    creadoEn: '2026-10-06T12:00:00.000Z',
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

const SESION_ENCARGADA = crearSesion({
  usuario: { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
});
const SESION_EMPACADOR = crearSesion({
  usuario: { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' },
});

function renderizar(id = 2, sesion: ValorSesion = SESION_ENCARGADA) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/productos/:id', Component: PaginaProducto }], {
    initialEntries: [`/productos/${id}`],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

describe('PaginaProducto', function () {
  beforeEach(function () {
    obtenerProductoSimulado.mockReset();
    actualizarProductoSimulado.mockReset();
    listarCategoriasSimulado.mockReset();
    obtenerProductoSimulado.mockResolvedValue(crearProducto());
    listarCategoriasSimulado.mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
    actualizarProductoSimulado.mockImplementation(function (_id, cambios) {
      return Promise.resolve(
        crearProducto({
          nombre: cambios.nombre ?? 'Trapero de algodón',
          activo: cambios.activo ?? true,
        }),
      );
    });
  });

  it('solo el Administrador de la empresa ve el precio mayorista', async function () {
    vi.mocked(obtenerPrecioMayorista).mockResolvedValue({
      precioMayorista: null,
      descuentoGeneral: null,
    });
    renderizar();
    await screen.findByRole('heading', { name: 'Trapero de algodón' });
    expect(screen.queryByRole('heading', { name: 'Precio mayorista' })).toBeNull();
    expect(obtenerPrecioMayorista).not.toHaveBeenCalled();
    cleanup();

    renderizar(
      2,
      crearSesion({ usuario: { id: 1, nombre: 'Administrador', rolPredeterminado: 'dueno' } }),
    );
    expect(await screen.findByRole('heading', { name: 'Precio mayorista' })).toBeInTheDocument();
  });

  it('muestra los datos, el precio y las variantes sin el nombre "Única"', async function () {
    renderizar();

    expect(await screen.findByRole('heading', { name: 'Trapero de algodón' })).toBeInTheDocument();
    expect(screen.getAllByText('Bajo mínimo').length).toBeGreaterThan(0);
    const datos = screen.getByRole('form', { name: 'Datos del producto' });
    expect(normalizar(datos.textContent)).not.toContain('Precio vigente');
    expect(normalizar(screen.getByRole('region', { name: 'Precio' }).textContent)).toContain(
      '$ 11.000',
    );
    expect(within(datos).getByText('Sin ubicación')).toBeInTheDocument();
    const variantes = screen.getByRole('region', { name: 'Stock' });
    const tabla = within(variantes).getByRole('table');
    expect(within(tabla).queryByRole('columnheader', { name: 'Variante' })).not.toBeInTheDocument();
    expect(within(tabla).queryByText('Única')).not.toBeInTheDocument();
    const fila = within(tabla).getAllByRole('row')[1];
    expect(within(fila).getByText('2')).toBeInTheDocument();
    expect(within(fila).getByText('Bajo mínimo')).toBeInTheDocument();
    expect(normalizar(fila.textContent)).toContain('$ 7.000');
  });

  it('muestra el nombre de cada variante cuando el producto maneja variantes', async function () {
    obtenerProductoSimulado.mockResolvedValue(
      crearProducto({
        manejaVariantes: true,
        variantes: [
          { ...VARIANTE, id: 1, nombre: 'Azul', stockDisponible: 2, stockMinimo: 5 },
          { ...VARIANTE, id: 2, nombre: 'Gris', stockDisponible: 18, stockMinimo: 5 },
        ],
      }),
    );
    renderizar();

    const variantes = await screen.findByRole('region', { name: 'Variantes y stock' });
    const filas = within(within(variantes).getByRole('table')).getAllByRole('row');
    expect(within(filas[1]).getByText('Azul')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Bajo mínimo')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Gris')).toBeInTheDocument();
    expect(within(filas[2]).queryByText('Bajo mínimo')).not.toBeInTheDocument();
  });

  it('envía solo lo que cambió', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const nombre = await screen.findByLabelText('Nombre');
    const guardar = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();

    await usuario.clear(nombre);
    await usuario.type(nombre, 'Trapero grande');
    await screen.findByRole('option', { name: 'Hogar' });
    await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Hogar');
    await usuario.type(screen.getByLabelText('Descripción (opcional)'), 'Algodón 100%');
    await usuario.click(guardar);

    expect(actualizarProductoSimulado).toHaveBeenCalledWith(2, {
      nombre: 'Trapero grande',
      descripcion: 'Algodón 100%',
      categoriaId: 3,
    });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
  });

  it('desactivar pide confirmación y Cancelar no guarda', async function () {
    const usuario = userEvent.setup();
    renderizar();
    const casilla = await screen.findByLabelText('Producto activo');

    await usuario.click(casilla);
    const confirmacion = screen.getByRole('alertdialog');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Cancelar' }));

    expect(casilla).toBeChecked();
    expect(actualizarProductoSimulado).not.toHaveBeenCalled();

    await usuario.click(casilla);
    await usuario.click(screen.getByRole('button', { name: 'Confirmar desactivación' }));

    expect(actualizarProductoSimulado).toHaveBeenCalledWith(2, { activo: false });
  });

  it('muestra "El producto no existe" con un 404', async function () {
    obtenerProductoSimulado.mockRejectedValue(new ErrorApi(404, ['El producto no existe']));
    renderizar(999);

    expect(await screen.findByText('El producto no existe.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a productos' })).toHaveAttribute(
      'href',
      '/productos',
    );
  });

  describe('permisos de gestión', function () {
    const FOTO = {
      id: 5,
      url: '/api/archivos/b.webp',
      urlMiniatura: '/api/archivos/b-miniatura.webp',
      principal: false,
      varianteId: null,
    };
    const CON_FOTO_Y_PROGRAMADO = {
      fotos: [FOTO],
      precioProgramado: {
        id: 9,
        precio: 12500,
        vigenteDesde: '2026-11-01T05:00:00.000Z',
        estado: 'programado' as const,
      },
    };
    const ACCIONES_DE_GESTION = [
      'Agregar fotos',
      'Hacer principal',
      'Eliminar',
      'Cancelar',
      'Guardar precio',
      'Ver historial de precios',
      'Guardar cambios',
    ];

    it('un empacador con productos.ver ve la ficha en solo lectura sin acciones de gestión', async function () {
      const sinCosto: Partial<typeof VARIANTE> = { ...VARIANTE };
      delete sinCosto.costoPromedio;
      obtenerProductoSimulado.mockResolvedValue(
        crearProducto({
          ...CON_FOTO_Y_PROGRAMADO,
          variantes: [sinCosto as typeof VARIANTE],
        }),
      );

      renderizar(2, SESION_EMPACADOR);

      expect(
        await screen.findByRole('heading', { name: 'Trapero de algodón' }),
      ).toBeInTheDocument();
      const datos = screen.getByRole('region', { name: 'Datos del producto' });
      expect(within(datos).getByText('Aseo')).toBeInTheDocument();
      expect(within(datos).getByText('Activo')).toBeInTheDocument();
      expect(screen.getByText(/Próximo precio:/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Ver foto 1/ })).toBeInTheDocument();
      for (const nombre of ACCIONES_DE_GESTION) {
        expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('textbox', { name: 'Nombre' })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Producto activo' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Elegir fotos')).not.toBeInTheDocument();
      expect(screen.queryByText('Costo promedio')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Ver historial de movimientos' }),
      ).not.toBeInTheDocument();
      expect(listarPrecios).not.toHaveBeenCalled();
      expect(listarCategoriasSimulado).not.toHaveBeenCalled();
    });

    it('con productos.gestionar muestra las acciones de gestión y el costo', async function () {
      obtenerProductoSimulado.mockResolvedValue(crearProducto(CON_FOTO_Y_PROGRAMADO));

      renderizar();

      expect(
        await screen.findByRole('heading', { name: 'Trapero de algodón' }),
      ).toBeInTheDocument();
      for (const nombre of ACCIONES_DE_GESTION) {
        expect(screen.getByRole('button', { name: nombre })).toBeInTheDocument();
      }
      expect(screen.getByRole('textbox', { name: 'Nombre' })).toBeInTheDocument();
      expect(screen.getAllByText('Costo promedio').length).toBeGreaterThan(0);
      expect(
        screen.getByRole('button', { name: 'Ver historial de movimientos' }),
      ).toBeInTheDocument();
    });
  });
});
