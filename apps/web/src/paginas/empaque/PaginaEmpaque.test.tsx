import type {
  LineaPedidoPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoEmpacado,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { empacarPedido, listarPedidosPorEmpacar, marcarLineaEmpaque } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarPedidosPorEmpacar: vi.fn(),
    empacarPedido: vi.fn(),
    marcarLineaEmpaque: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarPedidosPorEmpacar);
const empacarSimulado = vi.mocked(empacarPedido);
const marcarSimulado = vi.mocked(marcarLineaEmpaque);
const RESPUESTA_EMPACADO: PedidoEmpacado = {
  numero: 1,
  estado: 'empacado',
  fechaEmpaque: '2026-11-09T15:00:00.000Z',
  empacador: { id: 3, nombre: 'Empacador' },
};
const EMPACADOR = { id: 3, nombre: 'Empacador', rol: 'empacador' as const };

function crearLinea(cambios: Partial<LineaPedidoPorEmpacar> = {}): LineaPedidoPorEmpacar {
  return {
    varianteId: 10,
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    variante: 'Azul',
    codigoVariante: 'T-AZ',
    cantidad: 3,
    ubicacion: { id: 1, cuarto: 'Cuarto 2', caja: 'Caja 1' },
    empacada: true,
    ...cambios,
  };
}

function crearPedido(cambios: Partial<PedidoPorEmpacar> = {}): PedidoPorEmpacar {
  return {
    numero: 15,
    fecha: '2026-11-01T15:00:00.000Z',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    nota: null,
    lineas: [crearLinea()],
    ...cambios,
  };
}

function crearPagina(
  pedidos: PedidoPorEmpacar[],
  cambios: Partial<PaginaPedidosPorEmpacar> = {},
): PaginaPedidosPorEmpacar {
  return { pedidos, total: pedidos.length, pagina: 1, porPagina: 20, totalPaginas: 1, ...cambios };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.findByRole('listitem', { name: `Pedido #${numero}` });
}

describe('PaginaEmpaque', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    empacarSimulado.mockReset();
    empacarSimulado.mockResolvedValue(RESPUESTA_EMPACADO);
    marcarSimulado.mockReset();
  });

  it('muestra número, fecha, cliente, indicaciones y cada línea con su ubicación', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([
        crearPedido({
          nota: 'Empacar en dos cajas',
          lineas: [
            crearLinea(),
            crearLinea({
              varianteId: 11,
              codigo: 'P-001',
              nombre: 'Escoba plástica',
              variante: null,
              codigoVariante: null,
              cantidad: 1,
              ubicacion: null,
            }),
          ],
        }),
      ]),
    );

    renderizarComo(EMPACADOR, '/empaque');

    const pedido = await tarjeta(15);
    expect(document.title).toBe('Por empacar · Almacenity');
    expect(screen.getByRole('heading', { level: 1, name: 'Por empacar' })).toBeInTheDocument();
    expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
    const texto = normalizar(pedido.textContent);
    expect(texto).toContain('Pedido #15');
    expect(texto).toContain(normalizar(formatearFecha('2026-11-01T15:00:00.000Z')));
    expect(texto).toContain('Tienda La Esquina');
    expect(texto).toContain('Indicaciones: Empacar en dos cajas');
    const [primera, segunda] = within(
      within(pedido).getByRole('list', { name: 'Productos del pedido #15' }),
    ).getAllByRole('listitem');
    const textoPrimera = normalizar(primera.textContent);
    expect(textoPrimera).toContain('3 ×');
    expect(textoPrimera).toContain('Toalla de baño');
    expect(textoPrimera).toContain('Azul');
    expect(textoPrimera).toContain('P-007 · T-AZ');
    expect(textoPrimera).toContain('Cuarto 2 · Caja 1');
    const textoSegunda = normalizar(segunda.textContent);
    expect(textoSegunda).toContain('1 ×');
    expect(textoSegunda).toContain('Escoba plástica');
    expect(textoSegunda).toContain('P-001');
    expect(textoSegunda).not.toContain('P-001 ·');
    expect(textoSegunda).toContain('Sin ubicación');
  });

  it('no muestra indicaciones si el pedido no tiene nota', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

    renderizarComo(EMPACADOR, '/empaque');

    await tarjeta(15);
    expect(screen.queryByText(/Indicaciones/)).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras consulta', function () {
    listarSimulado.mockReturnValue(
      new Promise(function () {
        return undefined;
      }),
    );

    renderizarComo(EMPACADOR, '/empaque');

    expect(screen.getByRole('status')).toHaveTextContent('Cargando pedidos por empacar…');
  });

  it('muestra la lista vacía', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));

    renderizarComo(EMPACADOR, '/empaque');

    expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']));
    listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

    renderizarComo(EMPACADOR, '/empaque');

    expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await tarjeta(15)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('paginación', function () {
    const PRIMERA = crearPagina([crearPedido({ numero: 1 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = crearPagina([crearPedido({ numero: 2 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(EMPACADOR, '/empaque');
      await tarjeta(1);
      expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(2)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Pedido #1' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('con una sola página no ofrece Cargar más', async function () {
      listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

      renderizarComo(EMPACADOR, '/empaque');

      await tarjeta(15);
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva la lista y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(EMPACADOR, '/empaque');
      await tarjeta(1);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Pedido #1' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(2)).toBeInTheDocument();
      await waitFor(function () {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });

  describe('marcar como empacado', function () {
    const UNO = crearPedido({ numero: 1 });
    const DOS = crearPedido({ numero: 2 });

    function botonDe(pedido: HTMLElement, nombre = 'Marcar como empacado') {
      return within(pedido).getByRole('button', { name: nombre });
    }

    async function abrirCola() {
      listarSimulado.mockResolvedValueOnce(crearPagina([UNO, DOS]));
      renderizarComo(EMPACADOR, '/empaque');
      return tarjeta(1);
    }

    it('llama a la acción solo con el pedido elegido', async function () {
      const usuario = userEvent.setup();
      const pedido = await abrirCola();
      listarSimulado.mockResolvedValue(crearPagina([DOS]));

      await usuario.click(botonDe(pedido));

      await waitFor(function () {
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(empacarSimulado).toHaveBeenCalledWith(1);
    });

    it('al responder retira el pedido y actualiza el total sin esperar la recarga', async function () {
      const usuario = userEvent.setup();
      const pedido = await abrirCola();
      listarSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();

      await usuario.click(botonDe(pedido));

      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #1' })).not.toBeInTheDocument();
      });
      expect(screen.getByRole('listitem', { name: 'Pedido #2' })).toBeInTheDocument();
      expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
    });

    it('recarga la cola para que la paginación no salte pedidos', async function () {
      const usuario = userEvent.setup();
      const pedido = await abrirCola();
      listarSimulado.mockResolvedValue(crearPagina([DOS]));

      await usuario.click(botonDe(pedido));

      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
    });

    it('al empacar el último pedido muestra la lista vacía', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(crearPagina([UNO]));
      listarSimulado.mockResolvedValue(crearPagina([]));
      renderizarComo(EMPACADOR, '/empaque');

      await usuario.click(botonDe(await tarjeta(1)));

      expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
    });

    it('bloquea solo ese pedido mientras procesa y no envía duplicados', async function () {
      const usuario = userEvent.setup();
      let responder: (valor: PedidoEmpacado) => void = function () {};
      empacarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      const pedido = await abrirCola();
      const otro = screen.getByRole('listitem', { name: 'Pedido #2' });
      listarSimulado.mockResolvedValue(crearPagina([DOS]));

      await usuario.dblClick(botonDe(pedido));

      const procesando = await within(pedido).findByRole('button', { name: 'Marcando…' });
      expect(procesando).toBeDisabled();
      await usuario.click(procesando);
      expect(empacarSimulado).toHaveBeenCalledTimes(1);
      expect(botonDe(otro)).toBeEnabled();

      responder(RESPUESTA_EMPACADO);

      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #1' })).not.toBeInTheDocument();
      });
    });

    it('si falla conserva el pedido, muestra el error y Reintentar vuelve a llamar', async function () {
      const usuario = userEvent.setup();
      empacarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['No se pudo empacar']));
      const pedido = await abrirCola();

      await usuario.click(botonDe(pedido));

      expect(await within(pedido).findByRole('alert')).toHaveTextContent('No se pudo empacar');
      expect(screen.getByRole('listitem', { name: 'Pedido #1' })).toBeInTheDocument();
      expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(1);

      listarSimulado.mockResolvedValue(crearPagina([DOS]));
      await usuario.click(botonDe(pedido, 'Reintentar'));

      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #1' })).not.toBeInTheDocument();
      });
      expect(empacarSimulado).toHaveBeenCalledTimes(2);
      expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
    });

    describe('cuando el pedido cambió de estado', function () {
      const TRES = crearPedido({ numero: 3 });
      const AVISO = 'El pedido cambió de estado y la lista se actualizó';
      const AVISO_FALLO = 'El pedido cambió de estado, pero no se pudo actualizar la lista.';
      const ERROR_LISTA = new ErrorApi(500, ['Falló la consulta']);
      const CONFLICTO = new ErrorApi(409, ['Solo se pueden empacar pedidos facturados']);

      it('avisa, recarga la cola y retira el pedido sin ofrecer reintento', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockResolvedValue(crearPagina([DOS]));

        await usuario.click(botonDe(pedido));

        expect(await screen.findByText(AVISO)).toHaveAttribute('role', 'status');
        expect(screen.queryByRole('listitem', { name: 'Pedido #1' })).not.toBeInTheDocument();
        expect(screen.getByRole('listitem', { name: 'Pedido #2' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenCalledTimes(2);
        });
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
        expect(await screen.findByText('1 pedido por empacar')).toBeInTheDocument();
      });

      it('muestra el aviso de actualización solo cuando termina la consulta', async function () {
        const usuario = userEvent.setup();
        let responder: (pagina: PaginaPedidosPorEmpacar) => void = function () {};
        empacarSimulado.mockRejectedValue(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockReturnValue(
          new Promise(function (resolver) {
            responder = resolver;
          }),
        );

        await usuario.click(botonDe(pedido));

        expect(
          await screen.findByText('El pedido cambió de estado. Actualizando la lista…'),
        ).toBeInTheDocument();
        expect(screen.queryByText(AVISO)).not.toBeInTheDocument();

        responder(crearPagina([DOS]));

        expect(await screen.findByText(AVISO)).toBeInTheDocument();
        expect(screen.queryByText(/Actualizando la lista/)).not.toBeInTheDocument();
      });

      it('si falla la consulta conserva el retiro, informa y ofrece actualizar', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockRejectedValue(ERROR_LISTA);

        await usuario.click(botonDe(pedido));

        expect(await screen.findByRole('alert')).toHaveTextContent(AVISO_FALLO);
        expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
        expect(screen.queryByRole('listitem', { name: 'Pedido #1' })).not.toBeInTheDocument();
        expect(screen.getByRole('listitem', { name: 'Pedido #2' })).toBeInTheDocument();
        expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Actualizar la lista' })).toBeEnabled();
      });

      it('reintentar la consulta no repite el POST y confirma al terminar', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockRejectedValueOnce(ERROR_LISTA);
        listarSimulado.mockResolvedValue(crearPagina([DOS]));
        await usuario.click(botonDe(pedido));
        const reintentar = await screen.findByRole('button', { name: 'Actualizar la lista' });
        expect(listarSimulado).toHaveBeenCalledTimes(2);

        await usuario.click(reintentar);

        expect(await screen.findByText(AVISO)).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenCalledTimes(3);
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: 'Actualizar la lista' }),
        ).not.toBeInTheDocument();
      });

      it('si el reintento de la consulta falla sigue ofreciéndolo sin repetir el POST', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockRejectedValue(ERROR_LISTA);
        await usuario.click(botonDe(pedido));

        await usuario.click(await screen.findByRole('button', { name: 'Actualizar la lista' }));

        await waitFor(function () {
          expect(listarSimulado).toHaveBeenCalledTimes(3);
        });
        expect(await screen.findByRole('alert')).toHaveTextContent(AVISO_FALLO);
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
      });

      it('si la cola queda vacía y falla la consulta solo ofrece actualizar', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        listarSimulado.mockResolvedValueOnce(crearPagina([UNO]));
        listarSimulado.mockRejectedValue(ERROR_LISTA);
        renderizarComo(EMPACADOR, '/empaque');

        await usuario.click(botonDe(await tarjeta(1)));

        expect(await screen.findByRole('alert')).toHaveTextContent(AVISO_FALLO);
        expect(screen.queryByText('No hay pedidos por empacar')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      });

      it('también retira los demás pedidos que la recarga ya no trae', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        listarSimulado.mockResolvedValueOnce(crearPagina([UNO, DOS, TRES]));
        listarSimulado.mockResolvedValue(crearPagina([TRES]));
        renderizarComo(EMPACADOR, '/empaque');

        await usuario.click(botonDe(await tarjeta(1)));

        await waitFor(function () {
          expect(screen.queryByRole('listitem', { name: 'Pedido #2' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('listitem', { name: 'Pedido #3' })).toBeInTheDocument();
        expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
        expect(screen.getByText(AVISO)).toBeInTheDocument();
      });

      it('conserva el aviso si la cola queda vacía', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        listarSimulado.mockResolvedValueOnce(crearPagina([UNO]));
        listarSimulado.mockResolvedValue(crearPagina([]));
        renderizarComo(EMPACADOR, '/empaque');

        await usuario.click(botonDe(await tarjeta(1)));

        expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
        expect(screen.getByText(AVISO)).toBeInTheDocument();
      });

      it('el aviso desaparece al marcar otro pedido', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValueOnce(CONFLICTO);
        const pedido = await abrirCola();
        listarSimulado.mockResolvedValue(crearPagina([DOS]));
        await usuario.click(botonDe(pedido));
        await screen.findByText(AVISO);
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenCalledTimes(2);
        });
        listarSimulado.mockResolvedValue(crearPagina([]));

        await usuario.click(botonDe(await tarjeta(2)));

        await waitFor(function () {
          expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
        });
      });
    });

    it.each([
      [403, 'No tienes permiso'],
      [404, 'El pedido no existe'],
      [500, 'Falló el servidor'],
    ])(
      'un error %i conserva el pedido, sin aviso ni recarga, y permite reintentar',
      async function (estado, mensaje) {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
        const pedido = await abrirCola();

        await usuario.click(botonDe(pedido));

        expect(await within(pedido).findByRole('alert')).toHaveTextContent(mensaje);
        expect(screen.queryByText(/cambió de estado/)).not.toBeInTheDocument();
        expect(listarSimulado).toHaveBeenCalledTimes(1);
        expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();

        listarSimulado.mockResolvedValue(crearPagina([DOS]));
        await usuario.click(botonDe(pedido, 'Reintentar'));

        await waitFor(function () {
          expect(empacarSimulado).toHaveBeenCalledTimes(2);
        });
      },
    );

    it('un reintento que vuelve a fallar sigue ofreciendo Reintentar', async function () {
      const usuario = userEvent.setup();
      empacarSimulado.mockRejectedValue(new ErrorApi(500, ['No se pudo empacar']));
      const pedido = await abrirCola();

      await usuario.click(botonDe(pedido));
      await usuario.click(await within(pedido).findByRole('button', { name: 'Reintentar' }));

      await waitFor(function () {
        expect(empacarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(await within(pedido).findByRole('alert')).toHaveTextContent('No se pudo empacar');
      expect(await within(pedido).findByRole('button', { name: 'Reintentar' })).toBeEnabled();
    });
  });

  describe('avance por producto', function () {
    const TOALLA = crearLinea({ empacada: false });
    const ESCOBA = crearLinea({
      varianteId: 11,
      nombre: 'Escoba plástica',
      variante: null,
      codigoVariante: null,
      empacada: false,
    });
    const PENDIENTE = crearPedido({ numero: 7, lineas: [TOALLA, ESCOBA] });
    const CASILLA_TOALLA = 'Empacado: Toalla de baño (Azul)';
    const CASILLA_ESCOBA = 'Empacado: Escoba plástica';

    function conLineas(lineas: LineaPedidoPorEmpacar[]): PedidoPorEmpacar {
      return { ...PENDIENTE, lineas };
    }

    async function abrir(pedido: PedidoPorEmpacar = PENDIENTE) {
      listarSimulado.mockResolvedValue(crearPagina([pedido]));
      renderizarComo(EMPACADOR, '/empaque');
      return tarjeta(pedido.numero);
    }

    it('muestra el estado guardado de cada línea y el avance', async function () {
      const pedido = await abrir(conLineas([{ ...TOALLA, empacada: true }, ESCOBA]));

      expect(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA })).toBeChecked();
      expect(within(pedido).getByRole('checkbox', { name: CASILLA_ESCOBA })).not.toBeChecked();
      expect(within(pedido).getByText('1 de 2 productos empacados')).toBeInTheDocument();
      expect(within(pedido).getByRole('button', { name: 'Marcar como empacado' })).toBeDisabled();
    });

    it('marcar una línea la guarda en el servidor y no la pierde al recargar', async function () {
      const usuario = userEvent.setup();
      const guardado = conLineas([{ ...TOALLA, empacada: true }, ESCOBA]);
      marcarSimulado.mockResolvedValue(guardado);
      const pedido = await abrir();

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(marcarSimulado).toHaveBeenCalledTimes(1);
      expect(marcarSimulado).toHaveBeenCalledWith(7, 10, true);
      expect(await within(pedido).findByText('1 de 2 productos empacados')).toBeInTheDocument();
      expect(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA })).toBeChecked();
      expect(empacarSimulado).not.toHaveBeenCalled();
    });

    it('desmarcar una línea la envía como no empacada', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockResolvedValue(conLineas([TOALLA, ESCOBA]));
      const pedido = await abrir(conLineas([{ ...TOALLA, empacada: true }, ESCOBA]));

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(marcarSimulado).toHaveBeenCalledWith(7, 10, false);
      expect(await within(pedido).findByText('0 de 2 productos empacados')).toBeInTheDocument();
      expect(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA })).not.toBeChecked();
    });

    it('habilita completar solo cuando todas las líneas están marcadas', async function () {
      const usuario = userEvent.setup();
      marcarSimulado
        .mockResolvedValueOnce(conLineas([{ ...TOALLA, empacada: true }, ESCOBA]))
        .mockResolvedValueOnce(
          conLineas([
            { ...TOALLA, empacada: true },
            { ...ESCOBA, empacada: true },
          ]),
        );
      const pedido = await abrir();
      const completar = within(pedido).getByRole('button', { name: 'Marcar como empacado' });

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));
      await within(pedido).findByText('1 de 2 productos empacados');
      expect(completar).toBeDisabled();
      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_ESCOBA }));

      expect(await within(pedido).findByText('2 de 2 productos empacados')).toBeInTheDocument();
      expect(completar).toBeEnabled();
    });

    it('bloquea la línea y el botón mientras se guarda, sin envíos duplicados', async function () {
      const usuario = userEvent.setup();
      let responder: (valor: PedidoPorEmpacar) => void = function () {};
      marcarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      const pedido = await abrir(conLineas([TOALLA]));
      const casilla = within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA });

      await usuario.click(casilla);

      expect(casilla).toBeChecked();
      expect(casilla).toBeDisabled();
      await usuario.click(casilla);
      expect(marcarSimulado).toHaveBeenCalledTimes(1);
      expect(within(pedido).getByRole('button', { name: 'Marcar como empacado' })).toBeDisabled();

      responder(conLineas([{ ...TOALLA, empacada: true }]));

      await waitFor(function () {
        expect(casilla).toBeEnabled();
      });
      expect(within(pedido).getByRole('button', { name: 'Marcar como empacado' })).toBeEnabled();
    });

    it('no permite completar mientras se desmarca una línea de un pedido completo', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      const pedido = await abrir(conLineas([{ ...TOALLA, empacada: true }]));
      const completar = within(pedido).getByRole('button', { name: 'Marcar como empacado' });
      expect(completar).toBeEnabled();

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA })).not.toBeChecked();
      expect(completar).toBeDisabled();
      await usuario.click(completar);
      expect(empacarSimulado).not.toHaveBeenCalled();
    });

    it('si falla guardar la línea conserva el estado anterior y muestra el error', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockRejectedValue(new ErrorApi(500, ['No se pudo guardar']));
      const pedido = await abrir();

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(await within(pedido).findByRole('alert')).toHaveTextContent('No se pudo guardar');
      expect(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA })).not.toBeChecked();
      expect(within(pedido).getByText('0 de 2 productos empacados')).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Pedido #7' })).toBeInTheDocument();
    });

    it('si el pedido cambió de estado al marcar una línea lo retira y avisa', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockRejectedValue(
        new ErrorApi(409, [
          'Solo se puede marcar el empaque de productos en pedidos listos para empacar',
        ]),
      );
      const pedido = await abrir();
      listarSimulado.mockResolvedValue(crearPagina([]));

      await usuario.click(within(pedido).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(
        await screen.findByText('El pedido cambió de estado y la lista se actualizó'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('listitem', { name: 'Pedido #7' })).not.toBeInTheDocument();
    });

    it('si el servidor rechaza completar por líneas sin marcar conserva el pedido y recarga su avance', async function () {
      const usuario = userEvent.setup();
      empacarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Faltan productos por empacar'], {
          statusCode: 409,
          message: 'Faltan productos por empacar',
          error: 'Conflict',
          lineas: [{ varianteId: 11, nombre: 'Escoba plástica' }],
        }),
      );
      const pedido = await abrir(
        conLineas([
          { ...TOALLA, empacada: true },
          { ...ESCOBA, empacada: true },
        ]),
      );
      listarSimulado.mockResolvedValue(
        crearPagina([conLineas([{ ...TOALLA, empacada: true }, ESCOBA])]),
      );

      await usuario.click(within(pedido).getByRole('button', { name: 'Marcar como empacado' }));

      expect(await within(pedido).findByRole('alert')).toHaveTextContent(
        'Faltan productos por empacar',
      );
      expect(await within(pedido).findByText('1 de 2 productos empacados')).toBeInTheDocument();
      expect(within(pedido).getByRole('checkbox', { name: CASILLA_ESCOBA })).not.toBeChecked();
      expect(screen.getByRole('listitem', { name: 'Pedido #7' })).toBeInTheDocument();
      expect(
        screen.queryByText('El pedido cambió de estado y la lista se actualizó'),
      ).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(2);
    });
  });

  it('sin empaque.gestionar la ruta termina en /sin-permiso', async function () {
    const enrutador = renderizarComo({ id: 2, nombre: 'Encargada', rol: 'encargada' }, '/empaque');

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });
    expect(listarSimulado).not.toHaveBeenCalled();
  });

  it('el empacador encuentra el control para activar los avisos de pedidos para empacar', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));
    renderizarComo(EMPACADOR, '/empaque');

    const control = await screen.findByRole('region', { name: 'Avisos de pedidos para empacar' });
    const titulo = screen.getByRole('heading', { level: 1, name: 'Por empacar' });
    expect(titulo.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.queryByRole('region', { name: 'Avisos de pedidos nuevos' }),
    ).not.toBeInTheDocument();
  });
});
