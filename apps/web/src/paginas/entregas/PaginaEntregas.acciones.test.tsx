import { screen, waitFor, within } from '@testing-library/react';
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
    expect(
      within(tarjeta(16))
        .getAllByRole('button')
        .map(function (boton) {
          return boton.getAttribute('aria-label');
        }),
    ).toEqual(['Marcar entregado pedido #16']);
    for (const numero of [15, 16]) {
      expect(within(tarjeta(numero)).getByRole('button').className).toContain('min-h-12');
    }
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
        await screen.findByRole('button', { name: 'Marcar entregado pedido #15' }),
      ).toBeInTheDocument();
      expect(tableroSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('confirmación de entrega', function () {
    it('marcar entregado pide confirmación y cancelar no envía nada', async function () {
      const usuario = userEvent.setup();
      await abrir();

      await usuario.click(screen.getByRole('button', { name: 'Marcar entregado pedido #16' }));

      const dialogo = within(tarjeta(16)).getByRole('alertdialog');
      expect(dialogo).toHaveAccessibleName('¿Marcar el pedido #16 como entregado?');
      expect(dialogo).toHaveAccessibleDescription(
        'Se descontarán del inventario las unidades del pedido. No se puede deshacer.',
      );
      expect(entregarSimulado).not.toHaveBeenCalled();

      await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(entregarSimulado).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'Marcar entregado pedido #16' }),
      ).toBeInTheDocument();
    });

    it('confirmar entrega envía una vez, avisa y vuelve a consultar el tablero', async function () {
      const usuario = userEvent.setup();
      entregarSimulado.mockResolvedValue({ ...EN_REPARTO, estado: 'entregado' });
      await abrir();
      tableroSimulado.mockResolvedValue(tablero({ asignadas: [EMPACADO_PROPIO] }));

      await usuario.click(screen.getByRole('button', { name: 'Marcar entregado pedido #16' }));
      await usuario.click(within(tarjeta(16)).getByRole('button', { name: 'Confirmar entrega' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
      expect(entregarSimulado).toHaveBeenCalledTimes(1);
      expect(entregarSimulado).toHaveBeenCalledWith(16);
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #16' })).not.toBeInTheDocument();
      });
      expect(tableroSimulado).toHaveBeenCalledTimes(2);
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

    it('confirmar entrega con doble clic envía una sola vez', async function () {
      const usuario = userEvent.setup();
      const espera = pendiente<PedidoEntrega>();
      entregarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      await usuario.click(screen.getByRole('button', { name: 'Marcar entregado pedido #16' }));
      const confirmar = within(tarjeta(16)).getByRole('button', { name: 'Confirmar entrega' });

      await usuario.dblClick(confirmar);

      expect(confirmar).toBeDisabled();
      expect(confirmar).toHaveTextContent('Registrando entrega…');
      expect(within(tarjeta(16)).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(entregarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver({ ...EN_REPARTO, estado: 'entregado' });
      expect(await screen.findByRole('status')).toHaveTextContent('Pedido #16 entregado');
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

      await usuario.click(screen.getByRole('button', { name: 'Marcar entregado pedido #16' }));
      await usuario.click(within(tarjeta(16)).getByRole('button', { name: 'Confirmar entrega' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo marcar como entregado el pedido #16: Este pedido está asignado a otro repartidor',
      );
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Pedido #16' })).not.toBeInTheDocument();
      });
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
