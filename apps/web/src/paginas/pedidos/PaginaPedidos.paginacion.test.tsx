import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  EstadoPedido,
  FiltroPedidosEmpleado,
  PaginaPedidosEmpleado,
  ResumenPedidoEmpleado,
} from '@almacenity/tipos';
import { obtenerResumenAlertas } from '../../api/inventario';
import { listarPedidosEmpleado } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { varianteDeEtiqueta } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarPedidosEmpleado: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarPedidosEmpleado);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};

function crearPedidos(
  cantidad: number,
  estado: EstadoPedido = 'facturado',
): ResumenPedidoEmpleado[] {
  return Array.from({ length: cantidad }, function (_valor, indice) {
    return {
      numero: indice + 1,
      mayorista: false,
      fecha: '2026-11-01T15:00:00.000Z',
      estado,
      total: 1000,
      unidades: 1,
      lineas: 1,
      cliente: { id: 4, nombre: 'Tienda La Esquina' },
    };
  });
}

function servir(pedidos: ResumenPedidoEmpleado[]) {
  listarSimulado.mockImplementation(function (filtro: FiltroPedidosEmpleado) {
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? 20;
    const respuesta: PaginaPedidosEmpleado = {
      pedidos: pedidos.slice((pagina - 1) * porPagina, pagina * porPagina),
      total: pedidos.length,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(pedidos.length / porPagina),
    };
    return Promise.resolve(respuesta);
  });
}

function numeros() {
  return within(screen.getByRole('list', { name: 'Pedidos' }))
    .getAllByRole('link')
    .map(function (enlace) {
      return Number(/^Pedido #(\d+),/.exec(enlace.getAttribute('aria-label') ?? '')?.[1]);
    });
}

function controles() {
  return screen.queryByRole('navigation', { name: 'Páginas de pedidos' });
}

function boton(nombre: 'Página anterior' | 'Página siguiente') {
  return within(controles() as HTMLElement).getByRole('button', { name: nombre });
}

function rango(desde: number, hasta: number) {
  return Array.from({ length: hasta - desde + 1 }, function (_valor, indice) {
    return desde + indice;
  });
}

async function abrir(ruta = '/pedidos') {
  const enrutador = renderizarComo(ENCARGADA, ruta);
  await screen.findByRole('list', { name: 'Pedidos' });
  return enrutador;
}

describe('PaginaPedidos: paginación y énfasis de pendientes', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
  });

  describe('paginación', function () {
    it('sin pedidos conserva el estado vacío y no muestra controles', async function () {
      servir([]);
      renderizarComo(ENCARGADA, '/pedidos');

      expect(await screen.findByText('Aún no hay pedidos')).toBeInTheDocument();
      expect(controles()).not.toBeInTheDocument();
    });

    it('con 1 pedido lo muestra sin controles', async function () {
      servir(crearPedidos(1));
      await abrir();

      expect(numeros()).toEqual([1]);
      expect(controles()).not.toBeInTheDocument();
    });

    it('con 20 pedidos los muestra todos sin controles y pide 20 por página', async function () {
      servir(crearPedidos(20));
      await abrir();

      expect(numeros()).toEqual(rango(1, 20));
      expect(controles()).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledWith(
        expect.objectContaining({ pagina: 1, porPagina: 20 }),
      );
    });

    it('con 21 pedidos muestra 20, avanza al restante, retrocede y deshabilita los extremos', async function () {
      const usuario = userEvent.setup();
      servir(crearPedidos(21));
      await abrir();

      expect(numeros()).toEqual(rango(1, 20));
      expect(controles()).toHaveTextContent('Página 1 de 2');
      expect(boton('Página anterior')).toBeDisabled();
      expect(boton('Página siguiente')).toBeEnabled();
      expect(within(controles() as HTMLElement).getByText('Página 1 de 2')).toHaveAttribute(
        'aria-live',
        'polite',
      );

      await usuario.click(boton('Página siguiente'));

      await waitFor(function () {
        expect(numeros()).toEqual([21]);
      });
      expect(controles()).toHaveTextContent('Página 2 de 2');
      expect(boton('Página siguiente')).toBeDisabled();
      expect(boton('Página anterior')).toBeEnabled();
      expect(screen.getByText('21 pedidos')).toBeInTheDocument();

      await usuario.click(boton('Página anterior'));

      await waitFor(function () {
        expect(numeros()).toEqual(rango(1, 20));
      });
    });

    it('con más pedidos recorre todas las páginas sin pasar de 20 y conservando el orden', async function () {
      const usuario = userEvent.setup();
      const pedidos = crearPedidos(47).reverse();
      servir(pedidos);
      await abrir();

      const vistos: number[] = [];
      const tamanos: number[] = [];
      for (let pagina = 1; pagina <= 3; pagina += 1) {
        await waitFor(function () {
          expect(controles()).toHaveTextContent(`Página ${pagina} de 3`);
        });
        await waitFor(function () {
          expect(numeros()[0]).toBe(pedidos[(pagina - 1) * 20].numero);
        });
        tamanos.push(numeros().length);
        vistos.push(...numeros());
        if (pagina < 3) {
          await usuario.click(boton('Página siguiente'));
        }
      }

      expect(tamanos).toEqual([20, 20, 7]);
      expect(vistos).toEqual(
        pedidos.map(function (pedido) {
          return pedido.numero;
        }),
      );
    });

    it('nunca dibuja más de 20 tarjetas aunque la respuesta traiga más', async function () {
      listarSimulado.mockResolvedValue({
        pedidos: crearPedidos(25),
        total: 25,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 2,
      });
      await abrir();

      expect(numeros()).toHaveLength(20);
    });

    it('al cambiar el estado vuelve a la primera página, también al regresar a un filtro ya paginado', async function () {
      const usuario = userEvent.setup();
      servir(crearPedidos(45));
      await abrir();
      await usuario.click(boton('Página siguiente'));
      await waitFor(function () {
        expect(controles()).toHaveTextContent('Página 2 de 3');
      });

      await usuario.click(screen.getByRole('button', { name: 'Pendiente' }));
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith(
          expect.objectContaining({ estado: 'pendiente', pagina: 1, porPagina: 20 }),
        );
      });
      expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Todos' }));

      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith(
          expect.objectContaining({ estado: undefined, pagina: 1, porPagina: 20 }),
        );
      });
      expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
      expect(boton('Página anterior')).toBeDisabled();
    });

    it('si al recargar hay menos pedidos, se ajusta a la última página disponible', async function () {
      const usuario = userEvent.setup();
      servir(crearPedidos(45));
      await abrir();
      await usuario.click(boton('Página siguiente'));
      await waitFor(function () {
        expect(controles()).toHaveTextContent('Página 2 de 3');
      });
      await usuario.click(boton('Página siguiente'));
      await waitFor(function () {
        expect(controles()).toHaveTextContent('Página 3 de 3');
      });
      servir(crearPedidos(25));

      act(function () {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });

      await waitFor(function () {
        expect(controles()).toHaveTextContent('Página 2 de 2');
      });
      await waitFor(function () {
        expect(numeros()).toEqual(rango(21, 25));
      });
      expect(listarSimulado).toHaveBeenLastCalledWith(
        expect.objectContaining({ pagina: 2, porPagina: 20 }),
      );
      act(function () {
        focusManager.setFocused(undefined);
      });
    });
  });

  describe('énfasis de pedidos pendientes', function () {
    const ESTADOS: EstadoPedido[] = [
      'pendiente',
      'facturado',
      'empacado',
      'en_reparto',
      'entregado',
      'cancelado',
    ];

    function tarjetaDe(numero: number) {
      return screen.getByRole('link', { name: new RegExp(`^Pedido #${numero},`) });
    }

    it('solo las tarjetas pendientes llevan borde, fondo, etiqueta de advertencia y el texto de acción', async function () {
      servir(
        ESTADOS.map(function (estado, indice) {
          return { ...crearPedidos(1, estado)[0], numero: indice + 1 };
        }),
      );
      await abrir();

      for (const [indice, estado] of ESTADOS.entries()) {
        const tarjeta = tarjetaDe(indice + 1);
        if (estado === 'pendiente') {
          expect(tarjeta).toHaveAttribute('data-pendiente', 'true');
          expect(tarjeta).toHaveClass('border-l-4', 'border-l-advertencia', 'bg-advertencia-suave');
          expect(tarjeta).not.toHaveClass('bg-superficie');
          expect(within(tarjeta).getByText('Por revisar y facturar')).toBeInTheDocument();
          expect(varianteDeEtiqueta(within(tarjeta).getByText('Pendiente'))).toBe('orange');
          expect(
            within(tarjeta).getByText('Pendiente').closest('.astryx-badge')!.querySelector('svg'),
          ).not.toBeNull();
          expect(tarjeta).toHaveAccessibleName(/^Pedido #1, Pendiente, por revisar y facturar,/);
        } else {
          expect(tarjeta).not.toHaveAttribute('data-pendiente');
          expect(tarjeta).toHaveClass('bg-superficie');
          expect(tarjeta).not.toHaveClass('border-l-4');
          expect(tarjeta).not.toHaveClass('bg-advertencia-suave');
          expect(within(tarjeta).queryByText('Por revisar y facturar')).not.toBeInTheDocument();
          expect(tarjeta.getAttribute('aria-label')).not.toMatch(/por revisar/);
        }
      }
    });

    it('el énfasis no cambia el enlace ni la acción de la tarjeta', async function () {
      servir(crearPedidos(1, 'pendiente'));
      await abrir();

      expect(tarjetaDe(1)).toHaveAttribute('href', '/pedidos/1');
    });
  });
});
