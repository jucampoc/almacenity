import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AlertaStock } from '@almacenity/tipos';
import { listarAlertas, listarCategorias } from '../../api/inventario';
import { PaginaAlertas } from './PaginaAlertas';
import { crearCategoriaDePrueba } from '../../pruebas/inventario';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, listarAlertas: vi.fn(), listarCategorias: vi.fn() };
});

const listarAlertasSimulado = vi.mocked(listarAlertas);

function crearAlertas(cantidad: number): AlertaStock[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    const numero = indice + 1;
    return {
      varianteId: numero,
      producto: {
        id: numero,
        codigo: `P-${String(numero).padStart(3, '0')}`,
        nombre: `Producto ${String(numero).padStart(2, '0')}`,
        fotoPrincipal: null,
        ubicacion: null,
        categoria: crearCategoriaDePrueba(1, 'Aseo'),
      },
      variante: null,
      stockActual: 1,
      stockReservado: 0,
      stockDisponible: 1,
      stockMinimo: 5,
      faltante: 4,
      agotado: false,
      costoPromedio: 1000,
      valorReposicion: 4000,
    };
  });
}

function nombres(desde: number, hasta: number) {
  return crearAlertas(hasta)
    .slice(desde - 1)
    .map(function (alerta) {
      return alerta.producto.nombre;
    });
}

function renderizar(ruta = '/alertas-stock') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter([{ path: '/alertas-stock', Component: PaginaAlertas }], {
    initialEntries: [ruta],
  });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <RouterProvider router={enrutador} />
    </QueryClientProvider>,
  );
  return enrutador;
}

function lista() {
  return screen.getByRole('list', { name: 'Alertas de stock' });
}

function visibles() {
  return within(lista())
    .getAllByRole('listitem')
    .map(function (tarjeta) {
      return tarjeta.getAttribute('aria-label');
    });
}

function controles() {
  return screen.queryByRole('navigation', { name: 'Páginas de alertas' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

async function abrir(ruta?: string) {
  const enrutador = renderizar(ruta);
  await screen.findByRole('list', { name: 'Alertas de stock' });
  return enrutador;
}

describe('PaginaAlertas: paginación y diseño', function () {
  beforeEach(function () {
    localStorage.clear();
    listarAlertasSimulado.mockReset();
    vi.mocked(listarCategorias).mockResolvedValue([
      crearCategoriaDePrueba(1, 'Aseo'),
      crearCategoriaDePrueba(3, 'Hogar'),
    ]);
  });

  afterEach(function () {
    vi.useRealTimers();
  });

  describe('paginación', function () {
    it('sin alertas conserva el estado vacío y no muestra controles', async function () {
      listarAlertasSimulado.mockResolvedValue([]);
      renderizar();

      expect(await screen.findByText('No hay productos bajo el stock mínimo')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Alertas de stock' })).not.toBeInTheDocument();
      expect(controles()).not.toBeInTheDocument();
    });

    it('con 1 alerta la muestra sin controles', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(1));
      await abrir();

      expect(visibles()).toEqual(['Producto 01']);
      expect(controles()).not.toBeInTheDocument();
    });

    it('con 9 alertas las muestra todas sin controles', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(9));
      await abrir();

      expect(visibles()).toEqual(nombres(1, 9));
      expect(controles()).not.toBeInTheDocument();
    });

    it('con 10 alertas muestra 9, avanza a la restante, retrocede y deshabilita los extremos', async function () {
      const usuario = userEvent.setup();
      listarAlertasSimulado.mockResolvedValue(crearAlertas(10));
      await abrir();

      expect(visibles()).toEqual(nombres(1, 9));
      expect(controles()).toHaveTextContent('Página 1 de 2');
      expect(boton('Página anterior')).toBeDisabled();
      expect(boton('Página siguiente')).toBeEnabled();
      expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
        'aria-live',
        'polite',
      );

      await usuario.click(boton('Página siguiente'));

      expect(visibles()).toEqual(['Producto 10']);
      expect(controles()).toHaveTextContent('Página 2 de 2');
      expect(boton('Página siguiente')).toBeDisabled();
      expect(boton('Página anterior')).toBeEnabled();

      await usuario.click(boton('Página anterior'));

      expect(visibles()).toEqual(nombres(1, 9));
    });

    it('con más alertas nunca muestra más de 9 y conserva el orden de la api', async function () {
      const usuario = userEvent.setup();
      const alertas = crearAlertas(26).reverse();
      listarAlertasSimulado.mockResolvedValue(alertas);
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

      expect(tamanos).toEqual([9, 9, 8]);
      expect(Math.max(...tamanos)).toBeLessThanOrEqual(9);
      expect(vistas).toEqual(
        alertas.map(function (alerta) {
          return alerta.producto.nombre;
        }),
      );
    });

    it('con 18 alertas forma dos páginas completas de 9', async function () {
      const usuario = userEvent.setup();
      listarAlertasSimulado.mockResolvedValue(crearAlertas(18));
      await abrir();

      expect(controles()).toHaveTextContent('Página 1 de 2');
      expect(visibles()).toEqual(nombres(1, 9));

      await usuario.click(boton('Página siguiente'));

      expect(visibles()).toEqual(nombres(10, 18));
      expect(boton('Página siguiente')).toBeDisabled();
    });

    it('el resumen y Reponer todo siguen considerando todas las alertas, no solo la página', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(12));
      await abrir();

      expect(
        screen.getByText(/12 alertas · 0 agotadas · Reponer todo cuesta aprox\./),
      ).toHaveTextContent(formatearPesos(48000).replace(/\s/g, ' '));
      expect(screen.getByRole('button', { name: 'Reponer todo' })).toBeInTheDocument();
    });

    it('al cambiar la categoría vuelve a la primera página', async function () {
      const usuario = userEvent.setup();
      listarAlertasSimulado.mockResolvedValue(crearAlertas(25));
      await abrir();
      await screen.findByRole('option', { name: 'Hogar' });
      await usuario.click(boton('Página siguiente'));
      await usuario.click(boton('Página siguiente'));
      expect(controles()).toHaveTextContent('Página 3 de 3');

      await usuario.selectOptions(screen.getByLabelText('Categoría'), 'Hogar');

      await waitFor(function () {
        expect(listarAlertasSimulado).toHaveBeenLastCalledWith({ categoriaId: 3 });
      });
      expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
      expect(visibles()[0]).toBe('Producto 01');
      expect(boton('Página anterior')).toBeDisabled();
    });

    it('al cambiar la búsqueda vuelve a la primera página', async function () {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      listarAlertasSimulado.mockResolvedValue(crearAlertas(25));
      await abrir();
      await usuario.click(boton('Página siguiente'));
      expect(controles()).toHaveTextContent('Página 2 de 3');

      await usuario.type(screen.getByLabelText('Buscar'), 'pro');
      await act(async function () {
        await vi.advanceTimersByTimeAsync(300);
      });

      await waitFor(function () {
        expect(listarAlertasSimulado).toHaveBeenLastCalledWith({ busqueda: 'pro' });
      });
      expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    });

    it('si al recargar hay menos alertas, se ajusta a la última página disponible', async function () {
      const usuario = userEvent.setup();
      listarAlertasSimulado.mockResolvedValue(crearAlertas(25));
      await abrir();
      await usuario.click(boton('Página siguiente'));
      await usuario.click(boton('Página siguiente'));
      listarAlertasSimulado.mockResolvedValue(crearAlertas(13));

      act(function () {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });

      expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
      expect(visibles()).toEqual(['Producto 10', 'Producto 11', 'Producto 12', 'Producto 13']);
      act(function () {
        focusManager.setFocused(undefined);
      });
    });
  });

  describe('diseño', function () {
    it('la cuadrícula usa 1, 2 y 3 columnas con los puntos de quiebre definidos y todo el ancho', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(4));
      await abrir();

      expect(lista()).toHaveClass('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
      expect(lista().className).not.toMatch(/\bxl:/);
      expect(lista().parentElement?.className ?? '').not.toMatch(/max-w-/);
    });

    it('cada tarjeta ocupa la altura de su fila, sin alturas fijas, y deja las acciones al pie', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(2));
      await abrir();

      const tarjeta = within(lista()).getAllByRole('listitem')[0];
      expect(tarjeta).toHaveClass('flex', 'flex-col', 'h-full', 'min-w-0');
      expect(tarjeta.className).not.toMatch(/\b(min-)?h-\d|\bh-\[/);
      const reponer = within(tarjeta).getByRole('button', { name: 'Reponer Producto 01' });
      const editar = within(tarjeta).getByRole('button', { name: 'Editar mínimo de Producto 01' });
      expect(reponer.parentElement).toBe(editar.parentElement);
      expect(reponer.parentElement).toHaveClass('flex-wrap');
      expect(reponer.parentElement?.parentElement).toHaveClass('mt-auto');
    });

    it('la etiqueta de estado va junto al nombre y código para escanear la tarjeta', async function () {
      listarAlertasSimulado.mockResolvedValue(crearAlertas(1));
      await abrir();

      const tarjeta = within(lista()).getByRole('listitem');
      const etiqueta = within(tarjeta).getByText('Bajo mínimo');
      const codigo = within(tarjeta).getByText(/P-001/);
      expect(etiqueta.closest('div')).toBe(codigo.closest('div'));
    });
  });
});
