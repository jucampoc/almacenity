import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { CuartoConCajas, ProductoResumen, UbicacionConConteo } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  crearCuarto,
  crearUbicacion,
  editarUbicacion,
  listarCuartos,
  listarProductos,
  listarUbicaciones,
  renombrarCuarto,
} from '../../api/inventario';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaUbicaciones } from './PaginaUbicaciones';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarProductos: vi.fn(),
    listarUbicaciones: vi.fn(),
    listarCuartos: vi.fn(),
    crearCuarto: vi.fn(),
    renombrarCuarto: vi.fn(),
    crearUbicacion: vi.fn(),
    editarUbicacion: vi.fn(),
  };
});

const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const EMPACADOR: UsuarioDePrueba = { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' };
const DESARROLLADOR: UsuarioDePrueba = {
  id: 9,
  nombre: 'Desarrollador',
  rolPredeterminado: 'desarrollador',
};

const CUARTOS: CuartoConCajas[] = [
  { id: 1, nombre: 'Cuarto 1', cajas: 2 },
  { id: 2, nombre: 'Cuarto vacío', cajas: 0 },
];
const UBICACIONES: UbicacionConConteo[] = [
  { id: 10, cuarto: 'Cuarto 1', caja: 'Caja 1', productos: 3 },
  { id: 11, cuarto: 'Cuarto 1', caja: 'Caja 2', productos: 1 },
];
const PRODUCTO_SIN_UBICACION: ProductoResumen = {
  id: 6,
  codigo: 'P-006',
  nombre: 'Cortina de baño',
  categoria: crearCategoriaDePrueba(1, 'Aseo'),
  ubicacion: null,
  precioVigente: 1000,
  descuentoPorcentaje: null,
  precioFinal: 1000,
  manejaVariantes: false,
  activo: true,
  stockDisponibleTotal: 1,
  bajoMinimo: false,
  fotoPrincipal: null,
};

function renderizar(usuario: UsuarioDePrueba, ruta = '/ubicaciones?vista=administrar') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/ubicaciones', Component: PaginaUbicaciones }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario })}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

function pestanas() {
  return within(screen.getByRole('tablist', { name: 'Vista' }))
    .getAllByRole('tab')
    .map(function (pestana) {
      return pestana.textContent?.replace(/ \(\d+\)$/, '');
    });
}

function seccionCuarto(nombre: string) {
  return screen.getByRole('region', { name: nombre });
}

async function abrirAdministracion(usuario: UsuarioDePrueba = ENCARGADA) {
  renderizar(usuario);
  await screen.findByRole('region', { name: 'Cuarto 1' });
}

describe('PaginaUbicaciones: administración de ubicaciones y cuartos', function () {
  beforeEach(function () {
    vi.mocked(listarProductos).mockReset();
    vi.mocked(listarProductos).mockResolvedValue([PRODUCTO_SIN_UBICACION]);
    vi.mocked(listarUbicaciones).mockReset();
    vi.mocked(listarUbicaciones).mockResolvedValue(UBICACIONES);
    vi.mocked(listarCuartos).mockReset();
    vi.mocked(listarCuartos).mockResolvedValue(CUARTOS);
    vi.mocked(crearCuarto).mockReset();
    vi.mocked(renombrarCuarto).mockReset();
    vi.mocked(crearUbicacion).mockReset();
    vi.mocked(editarUbicacion).mockReset();
  });

  describe('permisos', function () {
    it.each([
      ['el dueño', DUENO],
      ['la encargada', ENCARGADA],
      ['el desarrollador', DESARROLLADOR],
    ])(
      '%s ve la pestaña Administrar con los cuartos, incluidos los vacíos',
      async function (_caso, usuario) {
        await abrirAdministracion(usuario);

        expect(pestanas()).toEqual(['Sin ubicación', 'Por caja', 'Buscar', 'Administrar']);
        expect(seccionCuarto('Cuarto vacío')).toHaveTextContent('0 cajas');
        expect(screen.getByRole('form', { name: 'Crear cuarto' })).toBeInTheDocument();
      },
    );

    it('el empacador no ve la pestaña ni consulta los cuartos, aunque pida la vista en la URL', async function () {
      renderizar(EMPACADOR);

      expect(
        await screen.findByRole('list', { name: 'Productos sin ubicación' }),
      ).toBeInTheDocument();
      expect(pestanas()).toEqual(['Sin ubicación', 'Por caja', 'Buscar']);
      expect(screen.queryByRole('form', { name: 'Crear cuarto' })).not.toBeInTheDocument();
      expect(listarCuartos).not.toHaveBeenCalled();
    });

    it('el dueño no ve el botón de asignar porque no tiene ubicaciones.gestionar', async function () {
      renderizar(DUENO, '/ubicaciones');

      const tarjeta = await screen.findByRole('listitem', { name: 'Cortina de baño' });
      expect(within(tarjeta).queryByRole('button')).not.toBeInTheDocument();
    });

    it('la encargada y el empacador conservan el botón de asignar', async function () {
      renderizar(EMPACADOR, '/ubicaciones');

      const tarjeta = await screen.findByRole('listitem', { name: 'Cortina de baño' });
      expect(
        within(tarjeta).getByRole('button', { name: 'Asignar ubicación' }),
      ).toBeInTheDocument();
    });
  });

  describe('cuartos', function () {
    it('crea un cuarto, avisa y vuelve a consultar la lista', async function () {
      const usuario = userEvent.setup();
      vi.mocked(crearCuarto).mockResolvedValue({ id: 3, nombre: 'Bodega alta', cajas: 0 });
      await abrirAdministracion();
      const formulario = screen.getByRole('form', { name: 'Crear cuarto' });
      expect(within(formulario).getByRole('button', { name: 'Crear cuarto' })).toBeDisabled();

      await usuario.type(within(formulario).getByLabelText('Nuevo cuarto'), '  Bodega alta ');
      await usuario.click(within(formulario).getByRole('button', { name: 'Crear cuarto' }));

      expect(crearCuarto).toHaveBeenCalledWith({ nombre: 'Bodega alta' });
      expect(await screen.findByText('Cuarto creado')).toBeInTheDocument();
      await waitFor(function () {
        expect(listarCuartos).toHaveBeenCalledTimes(2);
      });
      expect(within(formulario).getByLabelText('Nuevo cuarto')).toHaveValue('');
    });

    it('un cuarto repetido muestra el error en el campo', async function () {
      const usuario = userEvent.setup();
      vi.mocked(crearCuarto).mockRejectedValue(
        new ErrorApi(409, ['Ya existe el cuarto "Cuarto 1"']),
      );
      await abrirAdministracion();
      const formulario = screen.getByRole('form', { name: 'Crear cuarto' });

      await usuario.type(within(formulario).getByLabelText('Nuevo cuarto'), 'cuarto 1');
      await usuario.click(within(formulario).getByRole('button', { name: 'Crear cuarto' }));

      expect(
        await within(formulario).findByText('Ya existe el cuarto "Cuarto 1"'),
      ).toBeInTheDocument();
      expect(within(formulario).getByLabelText('Nuevo cuarto')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(screen.queryByText('Cuarto creado')).not.toBeInTheDocument();
    });

    it('renombra un cuarto y la lista se actualiza', async function () {
      const usuario = userEvent.setup();
      vi.mocked(renombrarCuarto).mockResolvedValue({ id: 1, nombre: 'Cuarto principal', cajas: 2 });
      await abrirAdministracion();

      await usuario.click(
        within(seccionCuarto('Cuarto 1')).getByRole('button', { name: 'Renombrar Cuarto 1' }),
      );
      const formulario = screen.getByRole('form', { name: 'Renombrar Cuarto 1' });
      const campo = within(formulario).getByLabelText('Nombre del cuarto');
      expect(campo).toHaveValue('Cuarto 1');
      await usuario.clear(campo);
      await usuario.type(campo, 'Cuarto principal');
      await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cuarto' }));

      expect(renombrarCuarto).toHaveBeenCalledWith(1, { nombre: 'Cuarto principal' });
      expect(await screen.findByText('Cuarto renombrado')).toBeInTheDocument();
      await waitFor(function () {
        expect(listarUbicaciones).toHaveBeenCalledTimes(2);
      });
    });

    it('Cancelar cierra el formulario sin guardar', async function () {
      const usuario = userEvent.setup();
      await abrirAdministracion();

      await usuario.click(screen.getByRole('button', { name: 'Renombrar Cuarto 1' }));
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('form', { name: 'Renombrar Cuarto 1' })).not.toBeInTheDocument();
      expect(renombrarCuarto).not.toHaveBeenCalled();
    });

    it('sin cuartos muestra el estado vacío y permite crear el primero', async function () {
      vi.mocked(listarCuartos).mockResolvedValue([]);
      vi.mocked(listarUbicaciones).mockResolvedValue([]);
      renderizar(ENCARGADA);

      expect(
        await screen.findByText('Todavía no hay cuartos. Crea el primero arriba.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('form', { name: 'Crear cuarto' })).toBeInTheDocument();
    });

    it('un error de carga permite reintentar', async function () {
      const usuario = userEvent.setup();
      vi.mocked(listarCuartos)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la carga']))
        .mockResolvedValueOnce(CUARTOS);
      renderizar(ENCARGADA);

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('Falló la carga');
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('region', { name: 'Cuarto 1' })).toBeInTheDocument();
    });
  });

  describe('cajas', function () {
    it('el formulario de nueva caja está oculto al inicio en cada cuarto', async function () {
      await abrirAdministracion();

      for (const nombre of ['Cuarto 1', 'Cuarto vacío']) {
        const seccion = seccionCuarto(nombre);
        expect(
          within(seccion).getByRole('button', { name: `Nueva caja en ${nombre}` }),
        ).toHaveTextContent('Nueva caja');
        expect(within(seccion).queryByRole('form', { name: /Nueva caja/ })).not.toBeInTheDocument();
      }
    });

    it('"Nueva caja" abre el formulario solo en ese cuarto y Cancelar lo cierra sin guardar', async function () {
      const usuario = userEvent.setup();
      await abrirAdministracion();

      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto vacío' }));

      const formulario = within(seccionCuarto('Cuarto vacío')).getByRole('form', {
        name: 'Nueva caja en Cuarto vacío',
      });
      expect(within(formulario).getByLabelText('Nueva caja')).toBeInTheDocument();
      expect(
        within(seccionCuarto('Cuarto 1')).queryByRole('form', { name: /Nueva caja/ }),
      ).not.toBeInTheDocument();
      expect(
        within(seccionCuarto('Cuarto 1')).getByRole('button', { name: 'Nueva caja en Cuarto 1' }),
      ).toBeInTheDocument();
      expect(
        within(seccionCuarto('Cuarto vacío')).queryByRole('button', {
          name: 'Nueva caja en Cuarto vacío',
        }),
      ).not.toBeInTheDocument();

      await usuario.click(within(formulario).getByRole('button', { name: 'Cancelar' }));

      expect(
        within(seccionCuarto('Cuarto vacío')).queryByRole('form', { name: /Nueva caja/ }),
      ).not.toBeInTheDocument();
      expect(
        within(seccionCuarto('Cuarto vacío')).getByRole('button', {
          name: 'Nueva caja en Cuarto vacío',
        }),
      ).toBeInTheDocument();
      expect(crearUbicacion).not.toHaveBeenCalled();
    });

    it('los formularios de nueva caja son independientes entre cuartos', async function () {
      const usuario = userEvent.setup();
      await abrirAdministracion();

      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto 1' }));
      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto vacío' }));
      const formularioUno = screen.getByRole('form', { name: 'Nueva caja en Cuarto 1' });
      await usuario.click(within(formularioUno).getByRole('button', { name: 'Cancelar' }));

      expect(
        screen.queryByRole('form', { name: 'Nueva caja en Cuarto 1' }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('form', { name: 'Nueva caja en Cuarto vacío' })).toBeInTheDocument();
    });

    it('crear una caja la guarda en ese cuarto, cierra solo su formulario y vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      vi.mocked(crearUbicacion).mockResolvedValue({
        id: 12,
        cuarto: 'Cuarto vacío',
        caja: 'Caja A',
        productos: 0,
      });
      await abrirAdministracion();
      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto 1' }));
      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto vacío' }));
      const formulario = screen.getByRole('form', { name: 'Nueva caja en Cuarto vacío' });

      await usuario.type(within(formulario).getByLabelText('Nueva caja'), 'Caja A');
      await usuario.click(within(formulario).getByRole('button', { name: 'Agregar caja' }));

      expect(crearUbicacion).toHaveBeenCalledWith({ cuartoId: 2, caja: 'Caja A' });
      expect(await screen.findByText('Caja creada')).toBeInTheDocument();
      expect(
        screen.queryByRole('form', { name: 'Nueva caja en Cuarto vacío' }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('form', { name: 'Nueva caja en Cuarto 1' })).toBeInTheDocument();
      await waitFor(function () {
        expect(listarCuartos).toHaveBeenCalledTimes(2);
      });
    });

    it('una caja repetida muestra el error en su campo y deja el formulario abierto', async function () {
      const usuario = userEvent.setup();
      vi.mocked(crearUbicacion).mockRejectedValue(
        new ErrorApi(409, ['Ya existe la caja "Caja 1" en el cuarto "Cuarto 1"']),
      );
      await abrirAdministracion();
      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto 1' }));
      const formulario = screen.getByRole('form', { name: 'Nueva caja en Cuarto 1' });

      await usuario.type(within(formulario).getByLabelText('Nueva caja'), 'caja 1');
      await usuario.click(within(formulario).getByRole('button', { name: 'Agregar caja' }));

      expect(
        await within(formulario).findByText('Ya existe la caja "Caja 1" en el cuarto "Cuarto 1"'),
      ).toBeInTheDocument();
      expect(within(formulario).getByLabelText('Nueva caja')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(screen.getByRole('form', { name: 'Nueva caja en Cuarto 1' })).toBeInTheDocument();
    });

    it('tras un error del servidor se puede reintentar y al lograrlo se cierra el formulario', async function () {
      const usuario = userEvent.setup();
      vi.mocked(crearUbicacion)
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce({ id: 13, cuarto: 'Cuarto 1', caja: 'Caja 3', productos: 0 });
      await abrirAdministracion();
      await usuario.click(screen.getByRole('button', { name: 'Nueva caja en Cuarto 1' }));
      const formulario = screen.getByRole('form', { name: 'Nueva caja en Cuarto 1' });
      await usuario.type(within(formulario).getByLabelText('Nueva caja'), 'Caja 3');

      await usuario.click(within(formulario).getByRole('button', { name: 'Agregar caja' }));
      expect(await within(formulario).findByText('Error del servidor')).toBeInTheDocument();
      expect(within(formulario).getByLabelText('Nueva caja')).toHaveValue('Caja 3');

      await usuario.click(within(formulario).getByRole('button', { name: 'Agregar caja' }));

      expect(await screen.findByText('Caja creada')).toBeInTheDocument();
      expect(crearUbicacion).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByRole('form', { name: 'Nueva caja en Cuarto 1' }),
      ).not.toBeInTheDocument();
    });

    it('lista las cajas de cada cuarto con sus productos', async function () {
      await abrirAdministracion();

      expect(
        within(within(seccionCuarto('Cuarto 1')).getByRole('list', { name: 'Cajas de Cuarto 1' }))
          .getAllByRole('listitem')
          .map(function (caja) {
            return caja.getAttribute('aria-label');
          }),
      ).toEqual(['Caja 1', 'Caja 2']);
      expect(seccionCuarto('Cuarto 1')).toHaveTextContent('3 productos');
      expect(within(seccionCuarto('Cuarto vacío')).queryByRole('list')).not.toBeInTheDocument();
    });

    it('edita el nombre de una caja y la mueve a otro cuarto', async function () {
      const usuario = userEvent.setup();
      vi.mocked(editarUbicacion).mockResolvedValue({
        id: 11,
        cuarto: 'Cuarto vacío',
        caja: 'Caja 20',
        productos: 1,
      });
      await abrirAdministracion();

      await usuario.click(screen.getByRole('button', { name: 'Editar Caja 2 de Cuarto 1' }));
      const formulario = screen.getByRole('form', { name: 'Editar Caja 2' });
      expect(within(formulario).getByLabelText('Cuarto')).toHaveValue('1');
      const campo = within(formulario).getByLabelText('Nombre de la caja');
      await usuario.clear(campo);
      await usuario.type(campo, 'Caja 20');
      await usuario.selectOptions(within(formulario).getByLabelText('Cuarto'), 'Cuarto vacío');
      await usuario.click(within(formulario).getByRole('button', { name: 'Guardar caja' }));

      expect(editarUbicacion).toHaveBeenCalledWith(11, { cuartoId: 2, caja: 'Caja 20' });
      expect(await screen.findByText('Caja actualizada')).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: 'Editar Caja 2' })).not.toBeInTheDocument();
    });

    it('un error inesperado al editar se muestra sin cerrar el formulario', async function () {
      const usuario = userEvent.setup();
      vi.mocked(editarUbicacion).mockRejectedValue(new ErrorApi(500, ['Error del servidor']));
      await abrirAdministracion();

      await usuario.click(screen.getByRole('button', { name: 'Editar Caja 1 de Cuarto 1' }));
      await usuario.click(screen.getByRole('button', { name: 'Guardar caja' }));

      expect(await screen.findByText('Error del servidor')).toBeInTheDocument();
      expect(screen.getByRole('form', { name: 'Editar Caja 1' })).toBeInTheDocument();
    });
  });

  describe('distribución', function () {
    it('las tarjetas de una fila se estiran a la misma altura con la misma estructura', async function () {
      await abrirAdministracion();

      const rejilla = seccionCuarto('Cuarto 1').parentElement as HTMLElement;
      expect(rejilla).toHaveClass(
        'grid',
        'grid-cols-1',
        'items-stretch',
        '@3xl:grid-cols-2',
        '@6xl:grid-cols-3',
      );
      expect(rejilla).not.toHaveClass('items-start');
      expect(rejilla.parentElement).toHaveClass('@container');
      for (const nombre of ['Cuarto 1', 'Cuarto vacío']) {
        const seccion = seccionCuarto(nombre);
        expect(seccion.parentElement).toBe(rejilla);
        expect(seccion).toHaveClass('flex', 'flex-col', 'h-full', 'min-w-0');
        expect(seccion.className).not.toMatch(/\bh-\d|\bmin-h-\[|\bh-\[/);
        const accion = within(seccion).getByRole('button', { name: `Nueva caja en ${nombre}` });
        expect(accion.parentElement).toHaveClass('mt-auto');
        expect(seccion.lastElementChild).toBe(accion.parentElement);
      }
      expect(seccionCuarto('Cuarto vacío')).toHaveTextContent(
        'Este cuarto todavía no tiene cajas.',
      );
    });

    it('la lista de cajas tiene una altura máxima común y se desplaza por dentro', async function () {
      vi.mocked(listarCuartos).mockResolvedValue([{ id: 1, nombre: 'Cuarto 1', cajas: 25 }]);
      vi.mocked(listarUbicaciones).mockResolvedValue(
        Array.from({ length: 25 }, function (_valor, indice) {
          return { id: 100 + indice, cuarto: 'Cuarto 1', caja: `Caja ${indice + 1}`, productos: 0 };
        }),
      );
      await abrirAdministracion();

      const desplazable = within(seccionCuarto('Cuarto 1')).getByRole('region', {
        name: 'Cajas de Cuarto 1, desplazable',
      });
      expect(desplazable).toHaveClass('max-h-72', 'overflow-y-auto');
      expect(desplazable).toHaveAttribute('tabindex', '0');
      const lista = within(desplazable).getByRole('list', { name: 'Cajas de Cuarto 1' });
      expect(within(lista).getAllByRole('listitem')).toHaveLength(25);
      expect(seccionCuarto('Cuarto 1')).not.toHaveClass('overflow-y-auto');
      expect(
        within(seccionCuarto('Cuarto 1')).getByRole('button', { name: 'Nueva caja en Cuarto 1' }),
      ).not.toBeNull();
      expect(desplazable).not.toContainElement(
        within(seccionCuarto('Cuarto 1')).getByRole('button', { name: 'Nueva caja en Cuarto 1' }),
      );
    });

    it('el formulario de nuevo cuarto conserva un ancho cómodo y la página usa todo el ancho', async function () {
      await abrirAdministracion();

      const formulario = screen.getByRole('form', { name: 'Crear cuarto' });
      expect(formulario.parentElement).toHaveClass('w-full', 'sm:max-w-xl');
      const pagina = screen.getByRole('heading', { level: 1, name: 'Ubicaciones' })
        .parentElement as HTMLElement;
      expect(pagina.className).not.toMatch(/max-w-/);
    });
  });
});
