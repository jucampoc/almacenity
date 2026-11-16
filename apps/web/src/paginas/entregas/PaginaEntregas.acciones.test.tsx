import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PedidoEntrega, TableroEntregas, UsuarioSesion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { entregarPedido, iniciarEntrega, obtenerTableroEntregas } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerTableroEntregas: vi.fn(),
    iniciarEntrega: vi.fn(),
    entregarPedido: vi.fn(),
  };
});

const tableroSimulado = vi.mocked(obtenerTableroEntregas);
const iniciarSimulado = vi.mocked(iniciarEntrega);
const entregarSimulado = vi.mocked(entregarPedido);

const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};

function crearPedido(numero: number, estado: PedidoEntrega['estado']): PedidoEntrega {
  return {
    numero,
    estado,
    fecha: '2026-11-01T15:00:00.000Z',
    fechaEntrega: null,
    cliente: {
      id: numero,
      nombre: `Cliente ${numero}`,
      telefono: '3000000101',
      direccion: 'Calle 10 # 5-20',
    },
    nota: null,
    lineas: [
      {
        varianteId: 1,
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        codigoVariante: null,
        cantidad: 2,
      },
    ],
  };
}

const EMPACADO_PROPIO = crearPedido(15, 'empacado');
const EN_REPARTO = crearPedido(16, 'en_reparto');
const LIBRE = crearPedido(22, 'empacado');

function tablero(cambios: Partial<TableroEntregas> = {}): TableroEntregas {
  return { asignadas: [EMPACADO_PROPIO, EN_REPARTO], disponibles: [LIBRE], ...cambios };
}

function tarjeta(numero: number) {
  return screen.getByRole('listitem', { name: `Pedido #${numero}` });
}

function grupo(nombre: 'Mis entregas' | 'Disponibles') {
  return screen.getByRole('region', { name: new RegExp(`^${nombre}`) });
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  const promesa = new Promise<T>(function (resolucion) {
    resolver = resolucion;
  });
  return { promesa, resolver };
}

const RECORRIDO = 252;

function medir(this: HTMLElement): DOMRect {
  const ancho = this.getAttribute('role') === 'slider' ? 48 : RECORRIDO + 56;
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
}

function deslizador(numero: number) {
  return within(tarjeta(numero)).getByRole('slider', {
    name: `Marcar entregado pedido #${numero}`,
  });
}

async function deslizar(
  usuario: ReturnType<typeof userEvent.setup>,
  numero: number,
  distancia: number,
  puntero: 'MouseLeft' | 'TouchA' = 'MouseLeft',
) {
  const perilla = deslizador(numero);
  const nombre = puntero === 'TouchA' ? 'TouchA' : 'mouse';
  await usuario.pointer([
    { keys: `[${puntero}>]`, target: perilla, coords: { clientX: 10 } },
    { pointerName: nombre, target: perilla, coords: { clientX: 10 + distancia } },
    { keys: `[/${puntero}]`, target: perilla, coords: { clientX: 10 + distancia } },
  ]);
}

async function abrir() {
  renderizarComo(DISTRIBUIDOR, '/entregas');
  await screen.findByRole('list', { name: 'Mis entregas' });
}

describe('PaginaEntregas: acciones', function () {
  beforeEach(function () {
    tableroSimulado.mockReset();
    iniciarSimulado.mockReset();
    entregarSimulado.mockReset();
    tableroSimulado.mockResolvedValue(tablero());
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(medir);
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  it('ofrece la acción que corresponde a cada pedido según su grupo y estado', async function () {
    await abrir();

    expect(within(tarjeta(22)).queryByRole('button')).not.toBeInTheDocument();
    expect(within(tarjeta(22)).getAllByRole('link')).toHaveLength(2);
    expect(
      within(tarjeta(15))
        .getAllByRole('button')
        .map(function (boton) {
          return boton.getAttribute('aria-label');
        }),
    ).toEqual(['Iniciar reparto pedido #15']);
    expect(within(tarjeta(16)).queryByRole('button')).not.toBeInTheDocument();
    expect(deslizador(16)).toHaveAttribute('aria-valuenow', '0');
    expect(within(tarjeta(16)).getByText('Desliza para marcar entregado')).toBeInTheDocument();
    expect(within(tarjeta(15)).queryByRole('slider')).not.toBeInTheDocument();
    expect(within(tarjeta(15)).getByRole('button').className).toContain('min-h-12');
    expect(deslizador(16).className).toContain('h-12');
  });

  describe('éxito', function () {
    it('los pedidos disponibles no ofrecen autoasignarse', async function () {
      await abrir();

      expect(within(grupo('Disponibles')).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument();
      expect(screen.getByRole('main')).not.toHaveTextContent(/Aceptar/);
    });

    it('iniciar reparto avisa y vuelve a consultar el tablero', async function () {
      const usuario = userEvent.setup();
      iniciarSimulado.mockResolvedValue({ ...EMPACADO_PROPIO, estado: 'en_reparto' });
      await abrir();
      tableroSimulado.mockResolvedValue(
        tablero({ asignadas: [{ ...EMPACADO_PROPIO, estado: 'en_reparto' }, EN_REPARTO] }),
      );

      await usuario.click(screen.getByRole('button', { name: 'Iniciar reparto pedido #15' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Iniciaste el reparto del pedido #15',
      );
      expect(iniciarSimulado).toHaveBeenCalledWith(15);
      expect(
        await screen.findByRole('slider', { name: 'Marcar entregado pedido #15' }),
      ).toBeInTheDocument();
      expect(tableroSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('deslizar para entregar', function () {
    it('el deslizamiento completo entrega una vez, avisa y vuelve a consultar el tablero', async function () {
      const usuario = userEvent.setup();
      entregarSimulado.mockResolvedValue({ ...EN_REPARTO, estado: 'entregado' });
      await abrir();
      tableroSimulado.mockResolvedValue(tablero({ asignadas: [EMPACADO_PROPIO] }));

      await deslizar(usuario, 16, RECORRIDO);

      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);
      expect(entregarSimulado).toHaveBeenCalledWith(16);
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #16' })).not.toBeInTheDocument();
      });
      expect(tableroSimulado).toHaveBeenCalledTimes(2);
    });

    it('con el tacto también entrega al completar el deslizamiento', async function () {
      const usuario = userEvent.setup();
      entregarSimulado.mockResolvedValue({ ...EN_REPARTO, estado: 'entregado' });
      await abrir();

      await deslizar(usuario, 16, RECORRIDO, 'TouchA');

      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);
    });

    it('con el teclado entrega al llegar al final', async function () {
      const usuario = userEvent.setup();
      entregarSimulado.mockResolvedValue({ ...EN_REPARTO, estado: 'entregado' });
      await abrir();
      deslizador(16).focus();

      await usuario.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
      expect(entregarSimulado).not.toHaveBeenCalled();
      await usuario.keyboard('{ArrowRight}');

      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);
    });

    it('un deslizamiento incompleto vuelve al inicio y no envía nada', async function () {
      const usuario = userEvent.setup();
      await abrir();

      await deslizar(usuario, 16, RECORRIDO * 0.6);

      expect(deslizador(16)).toHaveAttribute('aria-valuenow', '0');
      expect(deslizador(16)).toHaveAttribute('aria-disabled', 'false');
      expect(entregarSimulado).not.toHaveBeenCalled();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(tableroSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('doble clic', function () {
    it('iniciar reparto con doble clic envía una sola vez y bloquea el botón mientras espera', async function () {
      const usuario = userEvent.setup();
      const espera = pendiente<PedidoEntrega>();
      iniciarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      const boton = screen.getByRole('button', { name: 'Iniciar reparto pedido #15' });

      await usuario.dblClick(boton);
      await usuario.click(boton);

      expect(boton).toBeDisabled();
      expect(boton).toHaveTextContent('Iniciando…');
      expect(iniciarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver({ ...EMPACADO_PROPIO, estado: 'en_reparto' });
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Iniciaste el reparto del pedido #15',
      );
      expect(iniciarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos clics en el mismo instante en Iniciar reparto envían una sola vez', async function () {
      const espera = pendiente<PedidoEntrega>();
      iniciarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      const boton = screen.getByRole('button', { name: 'Iniciar reparto pedido #15' });

      fireEvent.click(boton);
      fireEvent.click(boton);

      await waitFor(function () {
        expect(iniciarSimulado).toHaveBeenCalled();
      });
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(iniciarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver({ ...EMPACADO_PROPIO, estado: 'en_reparto' });
      await screen.findByRole('status');
    });

    it('durante el envío el control queda deshabilitado y un segundo deslizamiento no envía', async function () {
      const usuario = userEvent.setup();
      const espera = pendiente<PedidoEntrega>();
      entregarSimulado.mockReturnValue(espera.promesa);
      await abrir();

      await deslizar(usuario, 16, RECORRIDO);
      await deslizar(usuario, 16, RECORRIDO);
      deslizador(16).focus();
      await usuario.keyboard('{End}');

      expect(deslizador(16)).toHaveAttribute('aria-disabled', 'true');
      expect(deslizador(16)).toHaveAttribute('aria-valuetext', 'Registrando entrega…');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver({ ...EN_REPARTO, estado: 'entregado' });
      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('errores', function () {
    it('un 409 al iniciar informa el error y refresca el tablero para quitar el pedido reasignado', async function () {
      const usuario = userEvent.setup();
      iniciarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Este pedido está asignado a otro repartidor']),
      );
      await abrir();
      tableroSimulado.mockResolvedValue(tablero({ asignadas: [EN_REPARTO] }));

      await usuario.click(screen.getByRole('button', { name: 'Iniciar reparto pedido #15' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo iniciar el reparto del pedido #15: Este pedido está asignado a otro repartidor',
      );
      await waitFor(function () {
        expect(tableroSimulado).toHaveBeenCalledTimes(2);
      });
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #15' })).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('un 409 al entregar también refresca el tablero', async function () {
      const usuario = userEvent.setup();
      entregarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Este pedido está asignado a otro repartidor']),
      );
      await abrir();
      tableroSimulado.mockResolvedValue(tablero({ asignadas: [EMPACADO_PROPIO] }));

      await deslizar(usuario, 16, RECORRIDO);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo marcar como entregado el pedido #16: Este pedido está asignado a otro repartidor',
      );
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #16' })).not.toBeInTheDocument();
      });
    });

    it('si entregar falla, el control vuelve al inicio, conserva el pedido y permite reintentar', async function () {
      const usuario = userEvent.setup();
      entregarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce({ ...EN_REPARTO, estado: 'entregado' });
      await abrir();

      await deslizar(usuario, 16, RECORRIDO);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo marcar como entregado el pedido #16: Error del servidor',
      );
      expect(tarjeta(16)).toBeInTheDocument();
      expect(deslizador(16)).toHaveAttribute('aria-valuenow', '0');
      expect(deslizador(16)).toHaveAttribute('aria-disabled', 'false');
      expect(tableroSimulado).toHaveBeenCalledTimes(1);

      await deslizar(usuario, 16, RECORRIDO);

      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(entregarSimulado).toHaveBeenCalledTimes(2);
    });

    it('otro error informa sin refrescar, conserva el pedido y permite reintentar', async function () {
      const usuario = userEvent.setup();
      iniciarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce({ ...EMPACADO_PROPIO, estado: 'en_reparto' });
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Iniciar reparto pedido #15' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo iniciar el reparto del pedido #15: Error del servidor',
      );
      expect(tableroSimulado).toHaveBeenCalledTimes(1);
      const reintentar = within(tarjeta(15)).getByRole('button', {
        name: 'Iniciar reparto pedido #15',
      });
      expect(reintentar).toBeEnabled();

      await usuario.click(reintentar);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Iniciaste el reparto del pedido #15',
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(iniciarSimulado).toHaveBeenCalledTimes(2);
    });
  });
});
