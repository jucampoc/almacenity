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

type Usuario = ReturnType<typeof userEvent.setup>;

const listarSimulado = vi.mocked(listarPedidosPorEmpacar);
const empacarSimulado = vi.mocked(empacarPedido);
const marcarSimulado = vi.mocked(marcarLineaEmpaque);
const EMPACADOR = { id: 3, nombre: 'Empacador', rol: 'empacador' as const };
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

function detalle(numero: number) {
  return screen.getByRole('article', { name: `Pedido #${numero}` });
}

function deslizador(numero: number) {
  return screen.getByRole('slider', { name: `Marcar empacado pedido #${numero}` });
}

async function abrirCola(pedidos: PedidoPorEmpacar[], ruta = '/empaque') {
  listarSimulado.mockResolvedValue(crearPagina(pedidos));
  const enrutador = renderizarComo(EMPACADOR, ruta);
  await screen.findByRole('list', { name: 'Pedidos por empacar' });
  return enrutador;
}

async function abrirPedido(usuario: Usuario, numero: number) {
  await usuario.click(elementoCola(numero));
  return detalle(numero);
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
      expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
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

      expect(screen.getByRole('status')).toHaveTextContent('Cargando pedidos por empacar…');
    });

    it('muestra la lista vacía sin espacio para un pedido abierto', async function () {
      listarSimulado.mockResolvedValue(crearPagina([]));

      renderizarComo(EMPACADOR, '/empaque');

      expect(await screen.findByText('No hay pedidos por empacar')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Pedido abierto' })).not.toBeInTheDocument();
    });

    it('muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockRejectedValueOnce(ERROR_LISTA);
      listarSimulado.mockResolvedValue(crearPagina([crearPedido()]));

      renderizarComo(EMPACADOR, '/empaque');

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Pedidos por empacar' })).toBeInTheDocument();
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
        await screen.findByRole('list', { name: 'Pedidos por empacar' });
        expect(screen.getByText('2 pedidos por empacar')).toBeInTheDocument();

        await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

        await waitFor(function () {
          expect(quizaElementoCola(2)).toBeInTheDocument();
        });
        expect(elementoCola(1)).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
        expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
      });

      it('si falla la página siguiente conserva la lista y reintenta solo esa página', async function () {
        const usuario = userEvent.setup();
        listarSimulado
          .mockResolvedValueOnce(PRIMERA)
          .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
          .mockResolvedValueOnce(SEGUNDA);
        renderizarComo(EMPACADOR, '/empaque');
        await screen.findByRole('list', { name: 'Pedidos por empacar' });

        await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
        expect(elementoCola(1)).toBeInTheDocument();

        await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

        await waitFor(function () {
          expect(quizaElementoCola(2)).toBeInTheDocument();
        });
        expect(listarSimulado).toHaveBeenCalledTimes(3);
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      });

      it('al abrir por enlace un pedido de otra página la carga hasta encontrarlo', async function () {
        listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);

        renderizarComo(EMPACADOR, '/empaque?pedido=2');

        expect(await screen.findByRole('article', { name: 'Pedido #2' })).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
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
      listarSimulado.mockResolvedValue(crearPagina([crearPedido({ numero: 16 })]));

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
      listarSimulado.mockResolvedValue(crearPagina([crearPedido({ numero: 16 })]));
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

      listarSimulado.mockResolvedValue(crearPagina([]));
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

        listarSimulado.mockResolvedValue(crearPagina([]));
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
      listarSimulado.mockResolvedValue(
        crearPagina([crearPedido({ lineas: [{ ...TOALLA, empacada: true }, ESCOBA] })]),
      );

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
        listarSimulado.mockResolvedValue(crearPagina([DOS]));

        await confirmarConTeclado(usuario, 1);

        expect(await screen.findByText(AVISO)).toHaveAttribute('role', 'status');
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
        listarSimulado.mockResolvedValue(crearPagina([DOS]));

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
        listarSimulado.mockResolvedValue(crearPagina([DOS]));
        await confirmarConTeclado(usuario, 1);
        await screen.findByText(AVISO);

        await usuario.click(elementoCola(2));

        expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
        expect(detalle(2)).toBeInTheDocument();
      });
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
