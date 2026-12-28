import type {
  LineaPedidoPorEmpacar,
  PaginaPedidosPorEmpacar,
  PedidoEmpacado,
  PedidoPorEmpacar,
} from '@almacenity/tipos';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  empacarPedido,
  listarPedidosPorEmpacar,
  marcarLineaEmpaque,
  obtenerPedidoPorEmpacar,
} from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarPedidosPorEmpacar: vi.fn(),
    empacarPedido: vi.fn(),
    marcarLineaEmpaque: vi.fn(),
    obtenerPedidoPorEmpacar: vi.fn(),
  };
});

type Usuario = ReturnType<typeof userEvent.setup>;

const listarSimulado = vi.mocked(listarPedidosPorEmpacar);
const empacarSimulado = vi.mocked(empacarPedido);
const marcarSimulado = vi.mocked(marcarLineaEmpaque);
const obtenerSimulado = vi.mocked(obtenerPedidoPorEmpacar);
const PAGINAS = 'Páginas de la cola de empaque';
const NO_EN_COLA = new ErrorApi(404, ['El pedido no está en la cola de empaque']);
let enServidor: PedidoPorEmpacar[] = [];
const EMPACADOR = { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' as const };
const REVISION = 'Revisé que todos los productos estén completos y empacados';
const AVISO = 'El pedido cambió de estado y la lista se actualizó';
const AVISO_FALLO = 'El pedido cambió de estado, pero no se pudo actualizar la lista.';
const ERROR_LISTA = new ErrorApi(500, ['Falló la consulta']);
const CONFLICTO = new ErrorApi(409, ['Solo se pueden empacar pedidos facturados']);
const ANCHO_PISTA = 308;
const ANCHO_PERILLA = 48;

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

const TOALLA = crearLinea({ empacada: false });
const ESCOBA = crearLinea({
  varianteId: 11,
  codigo: 'P-001',
  nombre: 'Escoba plástica',
  variante: null,
  codigoVariante: null,
  cantidad: 1,
  ubicacion: null,
  empacada: false,
});
const CASILLA_TOALLA = 'Empacado: Toalla de baño (Azul)';
const CASILLA_ESCOBA = 'Empacado: Escoba plástica';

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

function marcadas(...lineas: LineaPedidoPorEmpacar[]): LineaPedidoPorEmpacar[] {
  return lineas.map(function (linea) {
    return { ...linea, empacada: true };
  });
}

function crearPagina(
  pedidos: PedidoPorEmpacar[],
  cambios: Partial<PaginaPedidosPorEmpacar> = {},
): PaginaPedidosPorEmpacar {
  return { pedidos, total: pedidos.length, pagina: 1, porPagina: 20, totalPaginas: 1, ...cambios };
}

function respuestaEmpacado(numero: number): PedidoEmpacado {
  return {
    numero,
    estado: 'empacado',
    fechaEmpaque: '2026-11-09T15:00:00.000Z',
    empacador: { id: 3, nombre: 'Empacador' },
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function cola() {
  return screen.getByRole('list', { name: 'Pedidos por empacar' });
}

function elementoCola(numero: number) {
  return within(cola()).getByRole('button', { name: new RegExp(`^Pedido #${numero},`) });
}

function quizaElementoCola(numero: number) {
  return screen.queryByRole('button', { name: new RegExp(`^Pedido #${numero},`) });
}

function deslizador(numero: number) {
  return screen.getByRole('slider', { name: `Marcar empacado pedido #${numero}` });
}

function servir(pedidos: PedidoPorEmpacar[], cambios: Partial<PaginaPedidosPorEmpacar> = {}) {
  enServidor = pedidos;
  listarSimulado.mockResolvedValue(crearPagina(pedidos, cambios));
}

function buscarEnServidor(numero: number): Promise<PedidoPorEmpacar> {
  const pedido = enServidor.find(function (candidato) {
    return candidato.numero === numero;
  });
  return pedido ? Promise.resolve(pedido) : Promise.reject(NO_EN_COLA);
}

async function abrirCola(pedidos: PedidoPorEmpacar[], ruta = '/empaque') {
  servir(pedidos);
  const enrutador = renderizarComo(EMPACADOR, ruta);
  await screen.findByRole('list', { name: 'Pedidos por empacar' });
  return enrutador;
}

async function abrirPedido(usuario: Usuario, numero: number) {
  await usuario.click(elementoCola(numero));
  return screen.findByRole('article', { name: `Pedido #${numero}` });
}

async function abrirListo(usuario: Usuario, pedidos: PedidoPorEmpacar[], numero: number) {
  await abrirCola(pedidos);
  const abierto = await abrirPedido(usuario, numero);
  await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));
  return abierto;
}

async function confirmarConTeclado(usuario: Usuario, numero: number) {
  deslizador(numero).focus();
  await usuario.keyboard('{End}');
}

describe('PaginaEmpaque', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    enServidor = [];
    obtenerSimulado.mockReset();
    obtenerSimulado.mockImplementation(buscarEnServidor);
    empacarSimulado.mockReset();
    marcarSimulado.mockReset();
    empacarSimulado.mockImplementation(function (numero) {
      return Promise.resolve(respuestaEmpacado(numero));
    });
  });

  describe('cola', function () {
    it('muestra cada pedido con fecha, cliente y avance, sin abrir ninguno', async function () {
      await abrirCola([
        crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] }),
        crearPedido({ numero: 16, cliente: { id: 5, nombre: 'Granero Sol' } }),
      ]);

      expect(document.title).toBe('Por empacar · Almacenity');
      expect(screen.getByRole('heading', { level: 1, name: 'Por empacar' })).toBeInTheDocument();
      expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
      const primero = elementoCola(15);
      expect(primero).toHaveAccessibleName('Pedido #15, Tienda La Esquina, 1 de 2 líneas listas');
      expect(normalizar(primero.textContent)).toContain(
        normalizar(formatearFecha('2026-11-01T15:00:00.000Z')),
      );
      expect(elementoCola(16)).toHaveAccessibleName('Pedido #16, Granero Sol, 1 de 1 línea lista');
      expect(screen.queryByRole('article')).not.toBeInTheDocument();
      expect(screen.getByText('Elige un pedido de la cola para empacarlo.')).toBeInTheDocument();
    });

    it('muestra el estado de carga mientras consulta', function () {
      listarSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );

      renderizarComo(EMPACADOR, '/empaque');

      expect(obtenerEstado()).toHaveTextContent('Cargando pedidos por empacar…');
    });

    it('muestra la lista vacía sin espacio para un pedido abierto', async function () {
      servir([]);

      renderizarComo(EMPACADOR, '/empaque');

      expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: PAGINAS })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Pedido abierto' })).not.toBeInTheDocument();
    });

    it('muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockRejectedValueOnce(ERROR_LISTA);
      servir([crearPedido()]);

      renderizarComo(EMPACADOR, '/empaque');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Pedidos por empacar' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    describe('paginación', function () {
      function pedidosDesde(desde: number, cantidad: number): PedidoPorEmpacar[] {
        return Array.from({ length: cantidad }, function (_valor, indice) {
          return crearPedido({ numero: desde + indice });
        });
      }

      const PRIMERA = pedidosDesde(1, 20);
      const SEGUNDA = pedidosDesde(21, 20);
      const TERCERA = pedidosDesde(41, 5);

      function servirPaginas() {
        enServidor = [...PRIMERA, ...SEGUNDA, ...TERCERA];
        listarSimulado.mockImplementation(function ({ pagina = 1 }) {
          const paginas = [PRIMERA, SEGUNDA, TERCERA];
          return Promise.resolve(
            crearPagina(paginas[pagina - 1] ?? [], { total: 45, pagina, totalPaginas: 3 }),
          );
        });
      }

      function paginacion() {
        return screen.getByRole('navigation', { name: PAGINAS });
      }

      function numerosVisibles() {
        return within(cola())
          .getAllByRole('button')
          .map(function (boton) {
            return Number(/^Pedido #(\d+),/.exec(boton.getAttribute('aria-label') ?? '')?.[1]);
          });
      }

      it('pide 20 pedidos por página y nunca muestra más de 20', async function () {
        servir(pedidosDesde(1, 25), { total: 25, totalPaginas: 2 });

        renderizarComo(EMPACADOR, '/empaque');

        await screen.findByRole('list', { name: 'Pedidos por empacar' });
        expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
        expect(within(cola()).getAllByRole('listitem')).toHaveLength(20);
        expect(screen.getByText('25 pedidos por empacar')).toBeInTheDocument();
      });

      it('avanza y retrocede en orden, con la página actual y el total, y deshabilita los extremos', async function () {
        const usuario = userEvent.setup();
        servirPaginas();
        const enrutador = renderizarComo(EMPACADOR, '/empaque');
        await screen.findByRole('list', { name: 'Pedidos por empacar' });

        expect(paginacion()).toHaveTextContent('Página 1 de 3');
        expect(
          within(paginacion()).getByRole('button', { name: 'Página anterior' }),
        ).toBeDisabled();
        expect(numerosVisibles()).toEqual(
          PRIMERA.map(function (p) {
            return p.numero;
          }),
        );

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));
        await waitFor(function () {
          expect(numerosVisibles()[0]).toBe(21);
        });
        expect(enrutador.state.location.search).toBe('?pagina=2');
        expect(paginacion()).toHaveTextContent('Página 2 de 3');

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));
        await waitFor(function () {
          expect(numerosVisibles()).toEqual([41, 42, 43, 44, 45]);
        });
        expect(
          within(paginacion()).getByRole('button', { name: 'Página siguiente' }),
        ).toBeDisabled();
        expect(within(paginacion()).getByRole('button', { name: 'Página anterior' })).toBeEnabled();

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página anterior' }));
        await waitFor(function () {
          expect(numerosVisibles()[0]).toBe(21);
        });
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2, porPagina: 20 });
      });

      it('con una sola página oculta los controles', async function () {
        servir([crearPedido()]);

        renderizarComo(EMPACADOR, '/empaque');

        await screen.findByRole('list', { name: 'Pedidos por empacar' });
        expect(screen.queryByRole('navigation', { name: PAGINAS })).not.toBeInTheDocument();
      });

      it('una página fuera de rango en la dirección pasa a la última disponible', async function () {
        servirPaginas();

        const enrutador = renderizarComo(EMPACADOR, '/empaque?pagina=9');

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('?pagina=3');
        });
        await waitFor(function () {
          expect(numerosVisibles()).toEqual([41, 42, 43, 44, 45]);
        });
      });

      it('al empacar el único pedido de la última página pasa a la anterior', async function () {
        const usuario = userEvent.setup();
        const ultimo = crearPedido({ numero: 21 });
        enServidor = [...PRIMERA, ultimo];
        listarSimulado.mockImplementation(function ({ pagina = 1 }) {
          if (enServidor.includes(ultimo)) {
            return Promise.resolve(
              crearPagina(pagina === 2 ? [ultimo] : PRIMERA, {
                total: 21,
                pagina,
                totalPaginas: 2,
              }),
            );
          }
          return Promise.resolve(
            crearPagina(pagina === 1 ? PRIMERA : [], { total: 20, pagina, totalPaginas: 1 }),
          );
        });
        empacarSimulado.mockImplementation(function (numero) {
          enServidor = PRIMERA;
          return Promise.resolve(respuestaEmpacado(numero));
        });
        const enrutador = renderizarComo(EMPACADOR, '/empaque?pagina=2');
        await screen.findByRole('button', { name: /^Pedido #21,/ });
        const abierto = await abrirPedido(usuario, 21);
        await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));

        await confirmarConTeclado(usuario, 21);

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('');
        });
        await waitFor(function () {
          expect(numerosVisibles()[0]).toBe(1);
        });
        expect(screen.getByText(/^Pedido #21 marcado como empacado/)).toBeInTheDocument();
        expect(screen.queryByRole('navigation', { name: PAGINAS })).not.toBeInTheDocument();
      });

      it('mientras carga la página siguiente conserva la actual visible y ocupada', async function () {
        const usuario = userEvent.setup();
        servirPaginas();
        renderizarComo(EMPACADOR, '/empaque');
        await screen.findByRole('list', { name: 'Pedidos por empacar' });
        listarSimulado.mockReturnValueOnce(new Promise(function () {}));

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));

        expect(cola()).toHaveAttribute('aria-busy', 'true');
        expect(numerosVisibles()[0]).toBe(1);
        expect(screen.queryByText('Cargando pedidos por empacar…')).not.toBeInTheDocument();
      });

      it('al empacar el último pedido de la última página ajusta la página sin esperar la recarga', async function () {
        const usuario = userEvent.setup();
        const ultimo = crearPedido({ numero: 21 });
        enServidor = [...PRIMERA, ultimo];
        listarSimulado.mockImplementation(function ({ pagina = 1 }) {
          return Promise.resolve(
            crearPagina(pagina === 2 ? [ultimo] : PRIMERA, { total: 21, pagina, totalPaginas: 2 }),
          );
        });
        const enrutador = renderizarComo(EMPACADOR, '/empaque?pagina=2&pedido=21');
        const abierto = await screen.findByRole('article', { name: 'Pedido #21' });
        await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));
        listarSimulado.mockReturnValue(new Promise(function () {}));

        await confirmarConTeclado(usuario, 21);

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('');
        });
        expect(screen.queryByText('No hay pedidos por empacar')).not.toBeInTheDocument();
      });

      it('un pedido ya empacado no reaparece desde la caché al volver a abrirlo', async function () {
        const usuario = userEvent.setup();
        servir([crearPedido(), crearPedido({ numero: 16 })]);
        empacarSimulado.mockImplementation(function (numero) {
          enServidor = enServidor.filter(function (pedido) {
            return pedido.numero !== numero;
          });
          return Promise.resolve(respuestaEmpacado(numero));
        });
        const enrutador = renderizarComo(EMPACADOR, '/empaque?pedido=15');
        const abierto = await screen.findByRole('article', { name: 'Pedido #15' });
        await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));
        await confirmarConTeclado(usuario, 15);
        await screen.findByText(/^Pedido #15 marcado como empacado/);

        await act(async function () {
          await enrutador.navigate('/empaque?pedido=15');
        });

        expect(
          await screen.findByText('El pedido #15 no está en la cola de empaque.'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('article', { name: 'Pedido #15' })).not.toBeInTheDocument();
      });

      it('si falla una página conserva la anterior visible y permite reintentar', async function () {
        const usuario = userEvent.setup();
        servirPaginas();
        renderizarComo(EMPACADOR, '/empaque');
        await screen.findByRole('list', { name: 'Pedidos por empacar' });
        listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']));

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
        await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));
        await waitFor(function () {
          expect(numerosVisibles()[0]).toBe(21);
        });
      });

      it('abre por enlace un pedido de otra página sin recorrer la cola', async function () {
        servirPaginas();

        renderizarComo(EMPACADOR, '/empaque?pedido=43');

        const abierto = await screen.findByRole('article', { name: 'Pedido #43' });
        expect(abierto).toBeInTheDocument();
        expect(obtenerSimulado).toHaveBeenCalledWith(43);
        expect(listarSimulado).toHaveBeenCalledTimes(1);
        expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1, porPagina: 20 });
      });

      it('cambiar de página no cierra ni cambia el pedido abierto', async function () {
        const usuario = userEvent.setup();
        servirPaginas();
        const enrutador = renderizarComo(EMPACADOR, '/empaque?pedido=3');
        await screen.findByRole('article', { name: 'Pedido #3' });

        await usuario.click(within(paginacion()).getByRole('button', { name: 'Página siguiente' }));

        await waitFor(function () {
          expect(numerosVisibles()[0]).toBe(21);
        });
        expect(screen.getByRole('article', { name: 'Pedido #3' })).toBeInTheDocument();
        expect(screen.getAllByRole('article')).toHaveLength(1);
        expect(new URLSearchParams(enrutador.state.location.search).get('pedido')).toBe('3');
        expect(obtenerSimulado).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('pedido abierto', function () {
    it('muestra todos los productos con variante, cantidad, códigos, ubicación e indicaciones', async function () {
      const usuario = userEvent.setup();
      const enrutador = await abrirCola([
        crearPedido({ nota: 'Empacar en dos cajas', lineas: [TOALLA, ESCOBA] }),
      ]);

      const abierto = await abrirPedido(usuario, 15);

      expect(enrutador.state.location.search).toBe('?pedido=15');
      expect(elementoCola(15)).toHaveAttribute('aria-current', 'true');
      const texto = normalizar(abierto.textContent);
      expect(texto).toContain('Tienda La Esquina');
      expect(texto).toContain('Indicaciones: Empacar en dos cajas');
      const [primera, segunda] = within(
        within(abierto).getByRole('list', { name: 'Productos del pedido #15' }),
      ).getAllByRole('listitem');
      const textoPrimera = normalizar(primera.textContent);
      expect(textoPrimera).toContain('3 ×');
      expect(textoPrimera).toContain('Toalla de baño');
      expect(textoPrimera).toContain('Variante: Azul');
      expect(textoPrimera).toContain('P-007 · T-AZ');
      expect(textoPrimera).toContain('Cuarto 2 · Caja 1');
      expect(textoPrimera).toContain('Por empacar');
      const textoSegunda = normalizar(segunda.textContent);
      expect(textoSegunda).toContain('1 ×');
      expect(textoSegunda).toContain('Escoba plástica');
      expect(textoSegunda).not.toContain('Variante');
      expect(textoSegunda).not.toContain('P-001 ·');
      expect(textoSegunda).toContain('Sin ubicación');
    });

    it('no muestra indicaciones si el pedido no tiene nota', async function () {
      const usuario = userEvent.setup();
      await abrirCola([crearPedido()]);

      await abrirPedido(usuario, 15);

      expect(screen.queryByText(/Indicaciones/)).not.toBeInTheDocument();
    });

    it('al recargar abre el mismo pedido con el avance que guarda el servidor', async function () {
      await abrirCola(
        [crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] })],
        '/empaque?pedido=15',
      );

      const abierto = await screen.findByRole('article', { name: 'Pedido #15' });
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA })).toBeChecked();
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_ESCOBA })).not.toBeChecked();
      expect(within(abierto).getByText('1 de 2 líneas listas')).toBeInTheDocument();
    });

    it('Volver a la cola cierra el pedido', async function () {
      const usuario = userEvent.setup();
      const enrutador = await abrirCola([crearPedido()]);
      const abierto = await abrirPedido(usuario, 15);

      await usuario.click(within(abierto).getByRole('button', { name: 'Volver a la cola' }));

      expect(screen.queryByRole('article')).not.toBeInTheDocument();
      expect(enrutador.state.location.search).toBe('');
    });

    it('un pedido que no está en la cola lo indica y permite volver', async function () {
      const usuario = userEvent.setup();
      await abrirCola([crearPedido()], '/empaque?pedido=99');

      expect(
        await screen.findByText('El pedido #99 no está en la cola de empaque.'),
      ).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Volver a la cola' }));

      expect(screen.queryByText(/no está en la cola/)).not.toBeInTheDocument();
    });
  });

  describe('progreso', function () {
    it('indica cuántas líneas están listas y cuántas faltan', async function () {
      const usuario = userEvent.setup();
      await abrirCola([
        crearPedido({
          lineas: [{ ...TOALLA, empacada: true }, ESCOBA, { ...ESCOBA, varianteId: 12 }],
        }),
      ]);

      const abierto = await abrirPedido(usuario, 15);

      expect(within(abierto).getByText('1 de 3 líneas listas')).toBeInTheDocument();
      expect(within(abierto).getByText('Faltan 2')).toBeInTheDocument();
      const barra = within(abierto).getByRole('progressbar', { name: 'Avance del pedido #15' });
      expect(barra).toHaveAttribute('aria-valuenow', '1');
      expect(barra).toHaveAttribute('aria-valuemax', '3');
      expect(barra).toHaveAttribute('aria-valuetext', '1 de 3 líneas listas');
    });

    it('marcar una línea la guarda en el servidor y actualiza el progreso y la cola', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockResolvedValue(
        crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] }),
      );
      await abrirCola([crearPedido({ lineas: [TOALLA, ESCOBA] })]);
      const abierto = await abrirPedido(usuario, 15);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(marcarSimulado).toHaveBeenCalledTimes(1);
      expect(marcarSimulado).toHaveBeenCalledWith(15, 10, true);
      expect(await within(abierto).findByText('1 de 2 líneas listas')).toBeInTheDocument();
      expect(within(abierto).getByText('Falta 1')).toBeInTheDocument();
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA })).toBeChecked();
      expect(elementoCola(15)).toHaveAccessibleName(
        'Pedido #15, Tienda La Esquina, 1 de 2 líneas listas',
      );
      expect(empacarSimulado).not.toHaveBeenCalled();
    });

    it('desmarcar una línea la envía como no empacada', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockResolvedValue(crearPedido({ lineas: [TOALLA, ESCOBA] }));
      await abrirCola([crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] })]);
      const abierto = await abrirPedido(usuario, 15);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(marcarSimulado).toHaveBeenCalledWith(15, 10, false);
      expect(await within(abierto).findByText('0 de 2 líneas listas')).toBeInTheDocument();
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA })).not.toBeChecked();
    });

    it('bloquea la línea mientras se guarda y no envía duplicados', async function () {
      const usuario = userEvent.setup();
      let responder: (valor: PedidoPorEmpacar) => void = function () {};
      marcarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      await abrirCola([crearPedido({ lineas: [TOALLA] })]);
      const abierto = await abrirPedido(usuario, 15);
      const casilla = within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA });

      await usuario.click(casilla);

      expect(casilla).toBeChecked();
      expect(casilla).toBeDisabled();
      expect(within(abierto).getByText('Guardando…')).toBeInTheDocument();
      await usuario.click(casilla);
      expect(marcarSimulado).toHaveBeenCalledTimes(1);

      responder(crearPedido({ lineas: [{ ...TOALLA, empacada: true }] }));

      await waitFor(function () {
        expect(casilla).toBeEnabled();
      });
      expect(casilla).toBeChecked();
    });

    it('si falla guardar la línea conserva el estado anterior y muestra el error', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockRejectedValue(new ErrorApi(500, ['No se pudo guardar']));
      await abrirCola([crearPedido({ lineas: [TOALLA, ESCOBA] })]);
      const abierto = await abrirPedido(usuario, 15);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(await within(abierto).findByRole('alert')).toHaveTextContent('No se pudo guardar');
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA })).not.toBeChecked();
      expect(within(abierto).getByText('0 de 2 líneas listas')).toBeInTheDocument();
    });

    it('si el pedido cambió de estado al marcar una línea lo retira y avisa', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockRejectedValue(CONFLICTO);
      await abrirCola([crearPedido({ lineas: [TOALLA] }), crearPedido({ numero: 16 })]);
      const abierto = await abrirPedido(usuario, 15);
      servir([crearPedido({ numero: 16 })]);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(await screen.findByText(AVISO)).toBeInTheDocument();
      expect(screen.queryByRole('article')).not.toBeInTheDocument();
      expect(quizaElementoCola(15)).not.toBeInTheDocument();
      expect(elementoCola(16)).toBeInTheDocument();
    });
  });

  describe('revisión final', function () {
    it('con líneas pendientes indica cuántas faltan y no ofrece confirmar', async function () {
      const usuario = userEvent.setup();
      await abrirCola([crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] })]);

      const abierto = await abrirPedido(usuario, 15);

      const revision = within(abierto).getByRole('region', { name: 'Revisión final' });
      expect(revision).toHaveTextContent('Falta 1 por empacar');
      expect(within(revision).queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    });

    it('con todo marcado resume los productos y pide confirmar la revisión antes del deslizador', async function () {
      const usuario = userEvent.setup();
      await abrirCola([crearPedido({ lineas: marcadas(TOALLA, ESCOBA) })]);

      const abierto = await abrirPedido(usuario, 15);

      const revision = within(abierto).getByRole('region', { name: 'Revisión final' });
      expect(revision).toHaveTextContent('Empacaste 2 líneas con 4 unidades en total.');
      const resumen = within(revision).getByRole('list', {
        name: 'Resumen de productos empacados del pedido #15',
      });
      const elementos = within(resumen).getAllByRole('listitem');
      expect(elementos[0]).toHaveTextContent(/^3 ×\s*Toalla de baño \(Azul\)$/);
      expect(elementos[1]).toHaveTextContent(/^1 ×\s*Escoba plástica$/);
      const casilla = within(revision).getByRole('checkbox', { name: REVISION });
      expect(casilla).not.toBeChecked();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      expect(revision).toHaveTextContent(
        'Confirma la revisión para habilitar el cierre del pedido.',
      );

      await usuario.click(casilla);

      expect(deslizador(15)).toHaveAttribute('aria-disabled', 'false');
      expect(deslizador(15)).toHaveAccessibleDescription(/flecha derecha o la tecla Fin/);
    });

    it('desmarcar una línea después de revisar retira la confirmación y el deslizador', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockResolvedValue(
        crearPedido({ lineas: [TOALLA, { ...ESCOBA, empacada: true }] }),
      );
      const abierto = await abrirListo(
        usuario,
        [crearPedido({ lineas: marcadas(TOALLA, ESCOBA) })],
        15,
      );
      expect(deslizador(15)).toBeInTheDocument();

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      await within(abierto).findByText('1 de 2 líneas listas');
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      marcarSimulado.mockResolvedValue(crearPedido({ lineas: marcadas(TOALLA, ESCOBA) }));
      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));
      expect(await within(abierto).findByRole('checkbox', { name: REVISION })).not.toBeChecked();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    });

    it('oculta el deslizador mientras se guarda una línea', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockReturnValue(
        new Promise(function () {
          return undefined;
        }),
      );
      const abierto = await abrirListo(usuario, [crearPedido({ lineas: marcadas(TOALLA) })], 15);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }));

      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      expect(empacarSimulado).not.toHaveBeenCalled();
    });
  });

  describe('marcar empacado', function () {
    it('flujo completo: marca la última línea, revisa, desliza y retira el pedido', async function () {
      const usuario = userEvent.setup();
      marcarSimulado.mockResolvedValue(crearPedido({ lineas: marcadas(TOALLA, ESCOBA) }));
      const enrutador = await abrirCola([
        crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] }),
        crearPedido({ numero: 16 }),
      ]);
      const abierto = await abrirPedido(usuario, 15);

      await usuario.click(within(abierto).getByRole('checkbox', { name: CASILLA_ESCOBA }));
      await within(abierto).findByText('2 de 2 líneas listas');
      await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));
      servir([crearPedido({ numero: 16 })]);
      await confirmarConTeclado(usuario, 15);

      expect(
        await screen.findByText(/^Pedido #15 marcado como empacado el .+ por Empacador$/),
      ).toBeInTheDocument();
      expect(empacarSimulado).toHaveBeenCalledTimes(1);
      expect(empacarSimulado).toHaveBeenCalledWith(15);
      expect(screen.queryByRole('article')).not.toBeInTheDocument();
      expect(quizaElementoCola(15)).not.toBeInTheDocument();
      expect(screen.getByText('1 pedido por empacar')).toBeInTheDocument();
      expect(enrutador.state.location.search).toBe('');
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
    });

    it.each([
      ['mouse', 'MouseLeft'],
      ['touch', 'TouchA'],
    ] as const)('se confirma deslizando con %s', async function (_tipo, puntero) {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const ancho = this.getAttribute('role') === 'slider' ? ANCHO_PERILLA : ANCHO_PISTA;
        return {
          width: ancho,
          height: 48,
          top: 0,
          left: 0,
          right: ancho,
          bottom: 48,
          x: 0,
          y: 0,
        } as DOMRect;
      });
      const usuario = userEvent.setup();
      await abrirListo(usuario, [crearPedido()], 15);
      const perilla = deslizador(15);
      const nombre = puntero === 'TouchA' ? 'TouchA' : 'mouse';

      await usuario.pointer([
        { keys: `[${puntero}>]`, target: perilla, coords: { clientX: 20 } },
        { pointerName: nombre, target: perilla, coords: { clientX: 150 } },
        { pointerName: nombre, target: perilla, coords: { clientX: 300 } },
        { keys: `[/${puntero}]`, target: perilla, coords: { clientX: 300 } },
      ]);

      await waitFor(function () {
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
      });
      vi.restoreAllMocks();
    });

    it('mientras envía deshabilita el deslizador y las líneas, sin envíos duplicados', async function () {
      const usuario = userEvent.setup();
      let responder: (valor: PedidoEmpacado) => void = function () {};
      empacarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      const abierto = await abrirListo(usuario, [crearPedido()], 15);

      await confirmarConTeclado(usuario, 15);
      await usuario.keyboard('{End}{ArrowRight}');

      const perilla = deslizador(15);
      expect(perilla).toHaveAttribute('aria-disabled', 'true');
      expect(perilla).toHaveAttribute('aria-busy', 'true');
      expect(perilla).toHaveAttribute('aria-valuetext', 'Registrando empaque…');
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA })).toBeDisabled();
      expect(within(abierto).getByRole('checkbox', { name: REVISION })).toBeDisabled();
      expect(empacarSimulado).toHaveBeenCalledTimes(1);

      servir([]);
      responder(respuestaEmpacado(15));

      expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
      expect(empacarSimulado).toHaveBeenCalledTimes(1);
    });

    it.each([
      [403, 'No tienes permiso'],
      [404, 'El pedido no existe'],
      [500, 'Falló el servidor'],
    ])(
      'un error %i conserva el pedido y su avance, reinicia el deslizador y permite reintentar',
      async function (estado, mensaje) {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
        const abierto = await abrirListo(usuario, [crearPedido()], 15);

        await confirmarConTeclado(usuario, 15);

        expect(await within(abierto).findByRole('alert')).toHaveTextContent(mensaje);
        expect(screen.queryByText(/cambió de estado/)).not.toBeInTheDocument();
        expect(within(abierto).getByText('1 de 1 línea lista')).toBeInTheDocument();
        expect(within(abierto).getByRole('checkbox', { name: REVISION })).toBeChecked();
        expect(deslizador(15)).toHaveAttribute('aria-disabled', 'false');
        expect(deslizador(15)).toHaveAttribute('aria-valuenow', '0');
        expect(listarSimulado).toHaveBeenCalledTimes(1);

        servir([]);
        await confirmarConTeclado(usuario, 15);

        expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
        expect(empacarSimulado).toHaveBeenCalledTimes(2);
      },
    );

    it('si el servidor indica productos pendientes no cierra el pedido, recarga el avance y lo lista', async function () {
      const usuario = userEvent.setup();
      empacarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Faltan productos por empacar'], {
          statusCode: 409,
          message: 'Faltan productos por empacar',
          error: 'Conflict',
          lineas: [{ varianteId: 11, nombre: 'Escoba plástica' }],
        }),
      );
      const abierto = await abrirListo(
        usuario,
        [crearPedido({ lineas: marcadas(TOALLA, ESCOBA) })],
        15,
      );
      servir([crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] })]);

      await confirmarConTeclado(usuario, 15);

      const alerta = await within(abierto).findByRole('alert');
      expect(alerta).toHaveTextContent('El servidor indica que faltan productos por empacar:');
      expect(alerta).toHaveTextContent('Escoba plástica');
      expect(await within(abierto).findByText('1 de 2 líneas listas')).toBeInTheDocument();
      expect(within(abierto).getByRole('checkbox', { name: CASILLA_ESCOBA })).not.toBeChecked();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      expect(elementoCola(15)).toBeInTheDocument();
      expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(2);
      expect(empacarSimulado).toHaveBeenCalledTimes(1);
    });

    it('si el servidor indica pendientes y la recarga sigue mostrando todo marcado exige revisar otra vez', async function () {
      const usuario = userEvent.setup();
      empacarSimulado.mockRejectedValueOnce(
        new ErrorApi(409, ['Faltan productos por empacar'], {
          lineas: [{ varianteId: 10, nombre: 'Toalla de baño (Azul)' }],
        }),
      );
      const abierto = await abrirListo(usuario, [crearPedido()], 15);

      await confirmarConTeclado(usuario, 15);

      expect(await within(abierto).findByRole('alert')).toHaveTextContent('Toalla de baño (Azul)');
      expect(within(abierto).getByRole('checkbox', { name: REVISION })).not.toBeChecked();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();

      await usuario.click(within(abierto).getByRole('checkbox', { name: REVISION }));

      expect(within(abierto).queryByRole('alert')).not.toBeInTheDocument();
      expect(deslizador(15)).toHaveAttribute('aria-disabled', 'false');
    });

    describe('cuando el pedido cambió de estado', function () {
      const DOS = crearPedido({ numero: 2 });

      it('avisa, recarga la cola y retira el pedido sin ofrecer reintento', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        await abrirListo(usuario, [crearPedido({ numero: 1 }), DOS], 1);
        servir([DOS]);

        await confirmarConTeclado(usuario, 1);

        expect((await screen.findByText(AVISO)).closest('[role="status"]')).not.toBeNull();
        expect(screen.queryByRole('article')).not.toBeInTheDocument();
        expect(quizaElementoCola(1)).not.toBeInTheDocument();
        expect(elementoCola(2)).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenCalledTimes(2);
        });
        expect(await screen.findByText('1 pedido por empacar')).toBeInTheDocument();
      });

      it('si falla la consulta conserva el retiro y reintentarla no repite el envío', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        await abrirListo(usuario, [crearPedido({ numero: 1 }), DOS], 1);
        listarSimulado.mockRejectedValueOnce(ERROR_LISTA);
        servir([DOS]);

        await confirmarConTeclado(usuario, 1);

        expect(await screen.findByRole('alert')).toHaveTextContent(AVISO_FALLO);
        expect(quizaElementoCola(1)).not.toBeInTheDocument();
        await usuario.click(screen.getByRole('button', { name: 'Actualizar la lista' }));

        expect(await screen.findByText(AVISO)).toBeInTheDocument();
        expect(empacarSimulado).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });

      it('si la cola queda vacía y falla la consulta solo ofrece actualizar', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValue(CONFLICTO);
        await abrirListo(usuario, [crearPedido({ numero: 1 })], 1);
        listarSimulado.mockRejectedValue(ERROR_LISTA);

        await confirmarConTeclado(usuario, 1);

        expect(await screen.findByRole('alert')).toHaveTextContent(AVISO_FALLO);
        expect(screen.queryByText('No hay pedidos por empacar')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      });

      it('el aviso desaparece al abrir otro pedido', async function () {
        const usuario = userEvent.setup();
        empacarSimulado.mockRejectedValueOnce(CONFLICTO);
        await abrirListo(usuario, [crearPedido({ numero: 1 }), DOS], 1);
        servir([DOS]);
        await confirmarConTeclado(usuario, 1);
        await screen.findByText(AVISO);

        await usuario.click(elementoCola(2));

        expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
        expect(await screen.findByRole('article', { name: 'Pedido #2' })).toBeInTheDocument();
      });
    });
  });

  describe('estructura responsive', function () {
    function distribucion() {
      return screen.getByRole('region', { name: 'Cola de empaque' }).parentElement as HTMLElement;
    }

    it('sin pedido abierto la cola ocupa todo el ancho y reparte los pedidos en columnas según su contenedor', async function () {
      await abrirCola([crearPedido(), crearPedido({ numero: 16 })]);

      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass(
        '@container/empaque',
        'w-full',
      );
      expect(distribucion().className).not.toMatch(/grid-cols/);
      const seccion = screen.getByRole('region', { name: 'Cola de empaque' });
      expect(seccion).toHaveClass('@container/cola', 'flex');
      expect(seccion).not.toHaveClass('hidden');
      expect(cola()).toHaveClass('grid', '@xl/cola:grid-cols-2', '@4xl/cola:grid-cols-3');
      expect(elementoCola(15)).toHaveClass('min-h-control', 'w-full');
      expect(screen.queryByRole('region', { name: 'Pedido abierto' })).not.toBeInTheDocument();
    });

    it('con un pedido abierto usa dos columnas en contenedores amplios y una vista a la vez en los estrechos', async function () {
      const usuario = userEvent.setup();
      await abrirCola([crearPedido({ lineas: [TOALLA, ESCOBA] })]);

      const abierto = await abrirPedido(usuario, 15);

      expect(distribucion()).toHaveClass(
        '@4xl/empaque:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)]',
      );
      const seccion = screen.getByRole('region', { name: 'Cola de empaque' });
      expect(seccion).toHaveClass('hidden', '@4xl/empaque:flex');
      expect(cola().className).not.toMatch(/grid-cols/);
      expect(within(abierto).getByRole('button', { name: 'Volver a la cola' })).toHaveClass(
        '@4xl/empaque:hidden',
      );
      expect(abierto).toHaveClass('@container', 'min-w-0');
      expect(within(abierto).getByRole('list', { name: 'Productos del pedido #15' })).toHaveClass(
        'grid',
        '@xl:grid-cols-2',
        '@5xl:grid-cols-3',
      );
      expect(
        within(abierto).getByRole('checkbox', { name: CASILLA_TOALLA }).closest('label'),
      ).toHaveClass('min-h-control');
    });
  });

  it('sin empaque.gestionar la ruta termina en /sin-permiso', async function () {
    const enrutador = renderizarComo(
      { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' },
      '/empaque',
    );

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });
    expect(listarSimulado).not.toHaveBeenCalled();
  });

  it('no tiene un control propio para activar notificaciones', async function () {
    servir([]);
    renderizarComo(EMPACADOR, '/empaque');

    await screen.findByText('No hay pedidos por empacar');
    expect(screen.queryByRole('button', { name: /notificaciones/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Avisos de pedidos/ })).not.toBeInTheDocument();
  });
});
