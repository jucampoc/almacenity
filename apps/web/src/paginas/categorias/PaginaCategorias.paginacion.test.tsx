import { focusManager } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listarCategorias, obtenerResumenAlertas } from '../../api/inventario';
import { renderizarComo } from '../../pruebas/catalogo';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarCategorias: vi.fn(), obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarCategorias);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };

function crearCategorias(cantidad: number) {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    const numero = indice + 1;
    return crearCategoriaDePrueba(numero, `Categoría ${String(numero).padStart(2, '0')}`, 1);
  });
}

function nombres(desde: number, hasta: number) {
  return crearCategorias(hasta)
    .slice(desde - 1)
    .map(function (categoria) {
      return categoria.nombre;
    });
}

function visibles() {
  return within(screen.getByRole('list', { name: 'Categorías' }))
    .getAllByRole('listitem')
    .map(function (fila) {
      return fila.getAttribute('aria-label');
    });
}

function controles() {
  return screen.queryByRole('navigation', { name: 'Páginas de categorías' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

async function abrir() {
  renderizarComo(ENCARGADA, '/categorias');
  await screen.findByRole('list', { name: 'Categorías' });
}

describe('PaginaCategorias: paginación', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
  });

  it('sin categorías conserva el estado vacío y no muestra controles', async function () {
    listarSimulado.mockResolvedValue([]);
    renderizarComo(ENCARGADA, '/categorias');

    expect(
      await screen.findByText('Aún no hay categorías. Crea la primera arriba.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Categorías' })).not.toBeInTheDocument();
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 1 categoría la muestra sin controles', async function () {
    listarSimulado.mockResolvedValue(crearCategorias(1));
    await abrir();

    expect(visibles()).toEqual(['Categoría 01']);
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 10 categorías las muestra todas sin controles', async function () {
    listarSimulado.mockResolvedValue(crearCategorias(10));
    await abrir();

    expect(visibles()).toEqual(nombres(1, 10));
    expect(controles()).not.toBeInTheDocument();
  });

  it('con 11 categorías muestra 10, avanza a la restante y retrocede, deshabilitando los extremos', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockResolvedValue(crearCategorias(11));
    await abrir();

    expect(visibles()).toEqual(nombres(1, 10));
    expect(controles()).toHaveTextContent('Página 1 de 2');
    expect(boton('Página anterior')).toBeDisabled();
    expect(boton('Página siguiente')).toBeEnabled();
    expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    await usuario.click(boton('Página siguiente'));

    expect(visibles()).toEqual(['Categoría 11']);
    expect(controles()).toHaveTextContent('Página 2 de 2');
    expect(boton('Página siguiente')).toBeDisabled();
    expect(boton('Página anterior')).toBeEnabled();

    await usuario.click(boton('Página anterior'));

    expect(visibles()).toEqual(nombres(1, 10));
  });

  it('con más categorías nunca muestra más de 10 y conserva el orden de la api', async function () {
    const usuario = userEvent.setup();
    const categorias = crearCategorias(27).reverse();
    listarSimulado.mockResolvedValue(categorias);
    await abrir();

    const vistas: (string | null)[] = [];
    const tamanos: number[] = [];
    for (let pagina = 1; pagina <= 3; pagina += 1) {
      expect(controles()).toHaveTextContent(`Página ${pagina} de 3`);
      tamanos.push(visibles().length);
      vistas.push(...visibles());
      if (pagina < 3) {
        await usuario.click(boton('Página siguiente'));
      }
    }

    expect(tamanos).toEqual([10, 10, 7]);
    expect(Math.max(...tamanos)).toBeLessThanOrEqual(10);
    expect(vistas).toEqual(
      categorias.map(function (categoria) {
        return categoria.nombre;
      }),
    );
  });

  it('si al recargar hay menos categorías, se ajusta a la última página disponible', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockResolvedValue(crearCategorias(25));
    await abrir();
    await usuario.click(boton('Página siguiente'));
    await usuario.click(boton('Página siguiente'));
    expect(controles()).toHaveTextContent('Página 3 de 3');
    listarSimulado.mockResolvedValue(crearCategorias(12));

    act(function () {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(visibles()).toEqual(['Categoría 11', 'Categoría 12']);
    act(function () {
      focusManager.setFocused(undefined);
    });
  });

  it('si al recargar quedan 10 o menos, muestra todas sin controles', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockResolvedValue(crearCategorias(15));
    await abrir();
    await usuario.click(boton('Página siguiente'));
    listarSimulado.mockResolvedValue(crearCategorias(4));

    act(function () {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(await screen.findByRole('listitem', { name: 'Categoría 01' })).toBeInTheDocument();
    expect(visibles()).toEqual(nombres(1, 4));
    expect(controles()).not.toBeInTheDocument();
    act(function () {
      focusManager.setFocused(undefined);
    });
  });

  it('al eliminar desde una página, los destinos incluyen categorías de todas las páginas', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockResolvedValue(crearCategorias(12));
    await abrir();

    await usuario.click(
      within(screen.getByRole('listitem', { name: 'Categoría 01' })).getByRole('button', {
        name: 'Eliminar',
      }),
    );

    const destinos = within(screen.getByLabelText('Categoría de destino'))
      .getAllByRole('option')
      .map(function (opcion) {
        return opcion.textContent;
      });
    expect(destinos).toContain('Categoría 12');
    expect(destinos).toHaveLength(11);
  });
});
