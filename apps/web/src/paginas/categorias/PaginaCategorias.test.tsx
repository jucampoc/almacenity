import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesInventario,
  crearCategoria,
  eliminarCategoria,
  listarCategorias,
  moverProductosCategoria,
  obtenerResumenAlertas,
  renombrarCategoria,
} from '../../api/inventario';
import { renderizarComo } from '../../pruebas/catalogo';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return {
    ...original,
    listarCategorias: vi.fn(),
    crearCategoria: vi.fn(),
    renombrarCategoria: vi.fn(),
    moverProductosCategoria: vi.fn(),
    eliminarCategoria: vi.fn(),
    obtenerResumenAlertas: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarCategorias);
const crearSimulado = vi.mocked(crearCategoria);
const renombrarSimulado = vi.mocked(renombrarCategoria);
const moverSimulado = vi.mocked(moverProductosCategoria);
const eliminarSimulado = vi.mocked(eliminarCategoria);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const ASEO = crearCategoriaDePrueba(1, 'Aseo', 2);
const COCINA = crearCategoriaDePrueba(2, 'Cocina', 3, 2);
const HOGAR = crearCategoriaDePrueba(3, 'Hogar', 0);
const CONFLICTO_NOMBRE = new ErrorApi(409, ['La categoría ya existe'], {
  statusCode: 409,
  message: 'La categoría ya existe',
  error: 'Conflict',
});

function conflictoProductos(productos: number) {
  const mensaje = `La categoría tiene ${productos} producto${productos === 1 ? '' : 's'}. Muévelos a otra categoría antes de eliminarla.`;
  return new ErrorApi(409, [mensaje], {
    statusCode: 409,
    message: mensaje,
    error: 'Conflict',
    productos,
  });
}

function diferido<T>() {
  let resolver: (valor: T) => void = function () {};
  const promesa = new Promise<T>(function (resolverPromesa) {
    resolver = resolverPromesa;
  });
  return { promesa, resolver };
}

async function abrir(usuario: UsuarioDePrueba = ENCARGADA) {
  const enrutador = renderizarComo(usuario, '/categorias');
  await screen.findByRole('list', { name: 'Categorías' });
  return enrutador;
}

function fila(nombre: string) {
  return screen.getByRole('listitem', { name: nombre });
}

describe('PaginaCategorias', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    crearSimulado.mockReset();
    renombrarSimulado.mockReset();
    moverSimulado.mockReset();
    eliminarSimulado.mockReset();
    listarSimulado.mockResolvedValue([ASEO, COCINA, HOGAR]);
  });

  it('lista con los conteos y enlaza a los productos filtrados de cada categoría', async function () {
    await abrir();

    expect(document.title).toBe('Categorías · Almacenity');
    expect(within(fila('Aseo')).getByRole('link', { name: '2 productos' })).toHaveAttribute(
      'href',
      '/productos?categoria=1&estado=todos',
    );
    expect(
      within(fila('Cocina')).getByRole('link', { name: '3 productos · 2 activos' }),
    ).toHaveAttribute('href', '/productos?categoria=2&estado=todos');
    expect(within(fila('Hogar')).getByRole('link', { name: '0 productos' })).toBeInTheDocument();
  });

  it('sin categorías muestra el vacío', async function () {
    listarSimulado.mockResolvedValue([]);
    renderizarComo(ENCARGADA, '/categorias');

    expect(await screen.findByText(/Aún no hay categorías/)).toBeInTheDocument();
  });

  it('un error al cargar permite reintentar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(
      new ErrorApi(503, ['No se pudo conectar con el servidor']),
    );
    renderizarComo(ENCARGADA, '/categorias');

    const alerta = await screen.findByRole('alert');
    await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('list', { name: 'Categorías' })).toBeInTheDocument();
  });

  describe('crear', function () {
    it('crea, avisa, limpia el campo e invalida categorías, productos y catálogo', async function () {
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const usuario = userEvent.setup();
      crearSimulado.mockResolvedValue({ id: 9, nombre: 'Jardín' });
      await abrir();

      await usuario.type(screen.getByLabelText('Nueva categoría'), '  Jardín ');
      await usuario.click(screen.getByRole('button', { name: 'Crear' }));

      expect(crearSimulado).toHaveBeenCalledWith({ nombre: 'Jardín' });
      expect(await screen.findByText('Categoría creada')).toBeInTheDocument();
      expect(screen.getByLabelText('Nueva categoría')).toHaveValue('');
      expect(invalidar).toHaveBeenCalledWith({ queryKey: clavesInventario.categorias });
      expect(invalidar).toHaveBeenCalledWith({ queryKey: clavesInventario.productos });
      expect(invalidar).toHaveBeenCalledWith({ queryKey: ['catalogo'] });
      invalidar.mockRestore();
    });

    it('un nombre repetido muestra el 409 junto al campo', async function () {
      const usuario = userEvent.setup();
      crearSimulado.mockRejectedValue(CONFLICTO_NOMBRE);
      await abrir();

      await usuario.type(screen.getByLabelText('Nueva categoría'), 'aseo');
      await usuario.click(screen.getByRole('button', { name: 'Crear' }));

      const campo = screen.getByLabelText('Nueva categoría');
      await waitFor(function () {
        expect(campo).toHaveAttribute('aria-invalid', 'true');
      });
      expect(campo).toHaveAccessibleDescription('La categoría ya existe');
    });
  });

  describe('renombrar', function () {
    it('edita en la fila y guarda con aviso', async function () {
      const usuario = userEvent.setup();
      renombrarSimulado.mockResolvedValue({ id: 1, nombre: 'Limpieza' });
      await abrir();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Renombrar' }));
      const formulario = screen.getByRole('form', { name: 'Renombrar Aseo' });
      const campo = within(formulario).getByLabelText('Nombre');
      expect(campo).toHaveValue('Aseo');
      expect(campo).toHaveFocus();
      await usuario.clear(campo);
      await usuario.type(campo, 'Limpieza');
      await usuario.click(within(formulario).getByRole('button', { name: 'Guardar' }));

      expect(renombrarSimulado).toHaveBeenCalledWith(1, { nombre: 'Limpieza' });
      expect(await screen.findByText('Categoría renombrada')).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: 'Renombrar Aseo' })).not.toBeInTheDocument();
    });

    it('"Cancelar" y Escape cierran la edición sin guardar', async function () {
      const usuario = userEvent.setup();
      await abrir();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Renombrar' }));
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('form', { name: 'Renombrar Aseo' })).not.toBeInTheDocument();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Renombrar' }));
      await usuario.type(screen.getByLabelText('Nombre'), ' cambiado');
      await usuario.keyboard('{Escape}');
      expect(screen.queryByRole('form', { name: 'Renombrar Aseo' })).not.toBeInTheDocument();
      expect(renombrarSimulado).not.toHaveBeenCalled();
    });

    it('un nombre usado por otra categoría muestra el 409 junto al campo', async function () {
      const usuario = userEvent.setup();
      renombrarSimulado.mockRejectedValue(CONFLICTO_NOMBRE);
      await abrir();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Renombrar' }));
      const campo = screen.getByLabelText('Nombre');
      await usuario.clear(campo);
      await usuario.type(campo, 'HOGAR');
      await usuario.click(screen.getByRole('button', { name: 'Guardar' }));

      await waitFor(function () {
        expect(campo).toHaveAccessibleDescription('La categoría ya existe');
      });
      expect(screen.getByRole('form', { name: 'Renombrar Aseo' })).toBeInTheDocument();
    });
  });

  describe('eliminar', function () {
    it('sin productos pide confirmación dentro de la fila y elimina', async function () {
      const usuario = userEvent.setup();
      eliminarSimulado.mockResolvedValue(undefined);
      await abrir();

      await usuario.click(within(fila('Hogar')).getByRole('button', { name: 'Eliminar' }));
      const dialogo = within(fila('Hogar')).getByRole('alertdialog');
      expect(dialogo).toHaveTextContent('¿Eliminar la categoría Hogar?');
      expect(eliminarSimulado).not.toHaveBeenCalled();
      await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar eliminación' }));

      expect(eliminarSimulado).toHaveBeenCalledWith(3);
      expect(moverSimulado).not.toHaveBeenCalled();
      expect(await screen.findByText('Categoría eliminada')).toBeInTheDocument();
    });

    it('con productos ofrece mover y eliminar: mueve al destino elegido y luego elimina', async function () {
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const usuario = userEvent.setup();
      const traslado = diferido<{ movidos: number }>();
      const eliminacion = diferido<undefined>();
      moverSimulado.mockReturnValue(traslado.promesa);
      eliminarSimulado.mockReturnValue(eliminacion.promesa);
      await abrir();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Eliminar' }));
      const panel = within(fila('Aseo')).getByRole('alertdialog');
      expect(panel).toHaveTextContent(
        'Esta categoría tiene 2 productos. Para eliminarla, muévelos a:',
      );
      const selector = within(panel).getByLabelText('Categoría de destino');
      expect(
        within(selector)
          .getAllByRole('option')
          .map(function (opcion) {
            return opcion.textContent;
          }),
      ).toEqual(['Cocina', 'Hogar']);
      await usuario.selectOptions(selector, 'Hogar');
      await usuario.click(within(panel).getByRole('button', { name: 'Mover y eliminar' }));

      expect(obtenerEstado(panel)).toHaveTextContent('Moviendo productos…');
      expect(moverSimulado).toHaveBeenCalledWith(1, { categoriaDestinoId: 3 });
      expect(eliminarSimulado).not.toHaveBeenCalled();
      traslado.resolver({ movidos: 2 });

      await waitFor(function () {
        expect(obtenerEstado(panel)).toHaveTextContent('Eliminando…');
      });
      expect(eliminarSimulado).toHaveBeenCalledWith(1);
      expect(moverSimulado.mock.invocationCallOrder[0]).toBeLessThan(
        eliminarSimulado.mock.invocationCallOrder[0],
      );
      eliminacion.resolver(undefined);

      expect(await screen.findByText('2 productos movidos a Hogar')).toBeInTheDocument();
      expect(screen.getByText('Categoría eliminada')).toBeInTheDocument();
      expect(invalidar).toHaveBeenCalledWith({ queryKey: clavesInventario.categorias });
      invalidar.mockRestore();
    });

    it('si la eliminación falla después de mover, muestra el error, refresca y deja ver el conteo nuevo', async function () {
      const usuario = userEvent.setup();
      moverSimulado.mockResolvedValue({ movidos: 2 });
      eliminarSimulado.mockRejectedValue(conflictoProductos(1));
      await abrir();
      listarSimulado.mockResolvedValue([crearCategoriaDePrueba(1, 'Aseo', 1), COCINA, HOGAR]);

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Eliminar' }));
      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Mover y eliminar' }));

      expect(await screen.findByText('2 productos movidos a Cocina')).toBeInTheDocument();
      expect(
        await within(fila('Aseo')).findByText(
          'La categoría tiene 1 producto. Muévelos a otra categoría antes de eliminarla.',
        ),
      ).toBeInTheDocument();
      await waitFor(function () {
        expect(within(fila('Aseo')).getByRole('alertdialog')).toHaveTextContent(
          'Esta categoría tiene 1 producto.',
        );
      });
      expect(within(fila('Aseo')).getByRole('link', { name: '1 producto' })).toBeInTheDocument();
      expect(listarSimulado.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(screen.queryByText('Categoría eliminada')).not.toBeInTheDocument();
    });

    it('si es la única categoría explica que primero hay que crear otra', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValue([ASEO]);
      await abrir();

      await usuario.click(within(fila('Aseo')).getByRole('button', { name: 'Eliminar' }));

      const panel = within(fila('Aseo')).getByRole('alertdialog');
      expect(panel).toHaveTextContent('es la única. Primero crea otra categoría');
      expect(
        within(panel).queryByRole('button', { name: 'Mover y eliminar' }),
      ).not.toBeInTheDocument();
      await usuario.click(within(panel).getByRole('button', { name: 'Cancelar' }));
      expect(within(fila('Aseo')).queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  describe('acceso', function () {
    it.each([
      ['la encargada', ENCARGADA],
      [
        'un dueño con categorias.gestionar concedido',
        {
          id: 1,
          nombre: 'Dueño',
          rolPredeterminado: 'dueno' as const,
          permisos: ['usuarios.gestionar' as const, 'categorias.gestionar' as const],
        },
      ],
    ])('%s ve la sección', async function (_rol, usuario) {
      await abrir(usuario);

      expect(screen.getAllByRole('link', { name: 'Categorías' }).length).toBeGreaterThan(0);
    });

    it.each([
      ['dueño', { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' as const }],
      ['empacador', { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' as const }],
      [
        'distribuidor',
        { id: 4, nombre: 'Distribuidor', rolPredeterminado: 'distribuidor' as const },
      ],
      ['cliente', { id: 5, nombre: 'Cliente', rolPredeterminado: 'cliente' as const }],
    ])('el %s no puede entrar', async function (_rol, usuario) {
      const enrutador = renderizarComo(usuario, '/categorias');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(listarSimulado).not.toHaveBeenCalled();
    });
  });
});
