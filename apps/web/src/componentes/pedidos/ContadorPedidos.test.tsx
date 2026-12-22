import { act, screen, waitFor, within } from '@testing-library/react';
import { obtenerResumenAlertas } from '../../api/inventario';
import { listarPedidosEmpleado, obtenerPedido, obtenerResumenPedidos } from '../../api/ventas';
import { MENSAJE_ABRIR_RUTA } from '../../pwa/notificacionesSw';
import { renderizarComo } from '../../pruebas/catalogo';
import { borrarEmpresaPestana, guardarEmpresaPestana } from '../../sesion/almacenamiento';
import { abrirCanalEventos, type OpcionesCanal } from '../../tiempoReal/canalEventos';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerResumenPedidos: vi.fn(),
    listarPedidosEmpleado: vi.fn(),
    obtenerPedido: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

vi.mock('../../tiempoReal/canalEventos', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../tiempoReal/canalEventos')>();
  return { ...original, abrirCanalEventos: vi.fn() };
});

const resumen = vi.mocked(obtenerResumenPedidos);
const abrirCanal = vi.mocked(abrirCanalEventos);
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 3,
  nombre: 'Distribuidor',
  rolPredeterminado: 'distribuidor',
};
const EMPACADOR: UsuarioDePrueba = { id: 4, nombre: 'Empacador', rolPredeterminado: 'empacador' };
const CLIENTE: UsuarioDePrueba = { id: 5, nombre: 'Cliente', rolPredeterminado: 'cliente' };

let canales: { opciones: OpcionesCanal; cerrar: ReturnType<typeof vi.fn> }[];

function emitir(tipo: string) {
  act(function () {
    canales[canales.length - 1].opciones.alEvento(tipo);
  });
}

function enlacePedidosMenu() {
  return within(screen.getAllByRole('navigation', { name: 'Secciones' })[0]).getByRole('link', {
    name: /^Pedidos/,
  });
}

describe('Contador de pedidos pendientes en el menú', function () {
  beforeEach(function () {
    canales = [];
    guardarEmpresaPestana('bodega');
    resumen.mockReset();
    vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
    vi.mocked(listarPedidosEmpleado).mockResolvedValue({
      pedidos: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    vi.mocked(obtenerPedido).mockReturnValue(new Promise(function () {}));
    abrirCanal.mockReset();
    abrirCanal.mockImplementation(function (opciones) {
      const cerrar = vi.fn();
      canales.push({ opciones, cerrar });
      return cerrar;
    });
  });

  afterEach(function () {
    borrarEmpresaPestana();
  });

  describe('alcance y presentación', function () {
    it('muestra los pendientes junto a Pedidos con texto accesible, como el de alertas', async function () {
      resumen.mockResolvedValue({ pendientes: 3 });
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 3 pedidos pendientes');
      });
      expect(within(enlacePedidosMenu()).getByText('3')).toHaveAttribute('aria-hidden', 'true');
    });

    it('un solo pendiente usa el singular y más de 99 se abrevia', async function () {
      resumen.mockResolvedValue({ pendientes: 1 });
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 1 pedido pendiente');
      });
    });

    it('con más de 99 muestra 99+', async function () {
      resumen.mockResolvedValue({ pendientes: 140 });
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(within(enlacePedidosMenu()).getByText('99+')).toBeInTheDocument();
      });
    });

    it('sin pendientes no muestra insignia', async function () {
      resumen.mockResolvedValue({ pendientes: 0 });
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(resumen).toHaveBeenCalled();
      });
      expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos');
    });

    it('el distribuidor ve el contador de su propio alcance, que calcula la api', async function () {
      resumen.mockResolvedValue({ pendientes: 2 });
      renderizarComo(DISTRIBUIDOR, '/');

      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 2 pedidos pendientes');
      });
    });

    it.each([
      ['empacador', EMPACADOR],
      ['cliente', CLIENTE],
    ])('el %s no consulta pendientes ni abre el canal', async function (_rol, usuario) {
      renderizarComo(usuario, '/');

      await screen.findByRole('heading', { level: 1 });
      expect(resumen).not.toHaveBeenCalled();
      expect(abrirCanal).not.toHaveBeenCalled();
    });

    it('quien ve la sección Pedidos solo para crear, sin permiso de consulta, no recibe contador', async function () {
      renderizarComo(
        {
          id: 6,
          nombre: 'Vendedor',
          rolPredeterminado: 'distribuidor',
          permisos: ['clientes.registrar', 'pedidos.crear_por_cliente'],
        } as UsuarioDePrueba,
        '/',
      );

      await waitFor(function () {
        expect(enlacePedidosMenu()).toBeInTheDocument();
      });
      expect(resumen).not.toHaveBeenCalled();
      expect(abrirCanal).not.toHaveBeenCalled();
    });

    it('un error al consultar no rompe el menú', async function () {
      resumen.mockRejectedValue(new TypeError('sin red'));
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(resumen).toHaveBeenCalled();
      });
      expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos');
    });

    it('en "Más" del celular muestra a la vez los contadores de alertas y de pedidos', async function () {
      vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 2, agotadas: 0 });
      resumen.mockResolvedValue({ pendientes: 4 });
      renderizarComo(DUENO, '/');

      const mas = await screen.findByRole('button', { name: /Más$/ });
      await waitFor(function () {
        expect(mas).toHaveAccessibleName(/2 alertas de stock, 4 pedidos pendientes/);
      });
    });
  });

  describe('tiempo real', function () {
    it('abre un solo canal con el código de la empresa aunque se navegue', async function () {
      resumen.mockResolvedValue({ pendientes: 0 });
      const enrutador = renderizarComo(ENCARGADA, '/');
      await screen.findAllByRole('navigation', { name: 'Secciones' });

      await act(async function () {
        await enrutador.navigate('/pedidos');
      });
      await act(async function () {
        await enrutador.navigate('/alertas-stock');
      });

      expect(abrirCanal).toHaveBeenCalledTimes(1);
      expect(canales[0].opciones.codigoEmpresa).toBe('bodega');
      expect(canales[0].cerrar).not.toHaveBeenCalled();
    });

    it('sin empresa en la pestaña no abre el canal', async function () {
      borrarEmpresaPestana();
      resumen.mockResolvedValue({ pendientes: 0 });
      renderizarComo(ENCARGADA, '/');

      await waitFor(function () {
        expect(resumen).toHaveBeenCalled();
      });
      expect(abrirCanal).not.toHaveBeenCalled();
    });

    it('sube al crearse un pedido y baja cuando cambia de estado, desde cualquier sesión', async function () {
      resumen.mockResolvedValue({ pendientes: 2 });
      renderizarComo(ENCARGADA, '/');
      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 2 pedidos pendientes');
      });

      resumen.mockResolvedValue({ pendientes: 3 });
      emitir('pedidos');
      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 3 pedidos pendientes');
      });

      resumen.mockResolvedValue({ pendientes: 1 });
      emitir('pedidos');
      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 1 pedido pendiente');
      });
    });

    it('al conectarse por primera vez no repite la consulta, pero al reconectar resincroniza', async function () {
      resumen.mockResolvedValue({ pendientes: 2 });
      renderizarComo(ENCARGADA, '/');
      await waitFor(function () {
        expect(resumen).toHaveBeenCalledTimes(1);
      });

      emitir('conectado');
      emitir('latido');
      await new Promise(function (resolver) {
        setTimeout(resolver, 50);
      });
      expect(resumen).toHaveBeenCalledTimes(1);

      resumen.mockResolvedValue({ pendientes: 5 });
      emitir('conectado');
      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 5 pedidos pendientes');
      });
    });

    it('al abrir el listado de pedidos el contador se sincroniza con la api', async function () {
      resumen.mockResolvedValue({ pendientes: 2 });
      const enrutador = renderizarComo(ENCARGADA, '/');
      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos, 2 pedidos pendientes');
      });
      resumen.mockResolvedValue({ pendientes: 0 });

      await act(async function () {
        await enrutador.navigate('/pedidos');
      });

      await waitFor(function () {
        expect(enlacePedidosMenu()).toHaveAccessibleName('Pedidos');
      });
      expect(listarPedidosEmpleado).toHaveBeenCalled();
    });
  });

  describe('al tocar una notificación', function () {
    let trabajador: EventTarget;

    beforeEach(function () {
      trabajador = new EventTarget();
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: trabajador });
    });

    afterEach(function () {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    });

    it('navega al pedido que indica el service worker', async function () {
      resumen.mockResolvedValue({ pendientes: 0 });
      const enrutador = renderizarComo(ENCARGADA, '/');
      await screen.findAllByRole('navigation', { name: 'Secciones' });

      act(function () {
        trabajador.dispatchEvent(
          new MessageEvent('message', { data: { tipo: MENSAJE_ABRIR_RUTA, url: '/pedidos/57' } }),
        );
      });

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/pedidos/57');
      });
    });

    it('ignora otros mensajes del service worker', async function () {
      resumen.mockResolvedValue({ pendientes: 0 });
      const enrutador = renderizarComo(ENCARGADA, '/');
      await screen.findAllByRole('navigation', { name: 'Secciones' });

      act(function () {
        trabajador.dispatchEvent(
          new MessageEvent('message', { data: { tipo: 'otro', url: '/x' } }),
        );
      });

      expect(enrutador.state.location.pathname).toBe('/inicio');
    });
  });
});
