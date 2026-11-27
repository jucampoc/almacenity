import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  PedidoAsignacion,
  PedidoDespacho,
  PedidoEntrega,
  RepartidorDespacho,
  TableroDespacho,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  asignarEntrega,
  clavesVentas,
  obtenerDespachoEntregas,
  obtenerTableroEntregas,
} from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerDespachoEntregas: vi.fn(),
    obtenerTableroEntregas: vi.fn(),
    asignarEntrega: vi.fn(),
  };
});

const despachoSimulado = vi.mocked(obtenerDespachoEntregas);
const tableroSimulado = vi.mocked(obtenerTableroEntregas);
const asignarSimulado = vi.mocked(asignarEntrega);

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const ANA: RepartidorDespacho = { id: 4, nombre: 'Ana Repartidora' };
const BETO: RepartidorDespacho = { id: 9, nombre: 'Beto Mensajero' };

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
      direccion: `Calle ${numero} # 5-20`,
    },
    nota: numero === 22 ? 'Portón verde' : null,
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

function asignado(
  numero: number,
  estado: PedidoEntrega['estado'],
  repartidor: RepartidorDespacho,
): PedidoDespacho {
  return { ...crearPedido(numero, estado), repartidor };
}

const LIBRE = crearPedido(22, 'empacado');
const DE_ANA = asignado(15, 'empacado', ANA);
const EN_REPARTO = asignado(16, 'en_reparto', BETO);

function despacho(cambios: Partial<TableroDespacho> = {}): TableroDespacho {
  return {
    sinAsignar: [LIBRE],
    asignados: [DE_ANA, EN_REPARTO],
    repartidores: [ANA, BETO],
    ...cambios,
  };
}

function respuesta(pedido: PedidoEntrega, repartidor: RepartidorDespacho | null): PedidoAsignacion {
  return { ...pedido, estado: 'empacado', repartidor };
}

function tarjeta(numero: number) {
  return screen.getByRole('listitem', { name: `Pedido #${numero}` });
}

function grupo(nombre: 'Sin asignar' | 'Asignados') {
  return screen.getByRole('region', { name: new RegExp(`^${nombre}`) });
}

function selector(numero: number) {
  return within(tarjeta(numero)).getByRole('combobox');
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  const promesa = new Promise<T>(function (resolucion) {
    resolver = resolucion;
  });
  return { promesa, resolver };
}

async function abrir() {
  renderizarComo(ENCARGADA, '/entregas');
  await screen.findByRole('list', { name: 'Sin asignar' });
}

describe('PaginaEntregas: despacho', function () {
  beforeEach(function () {
    despachoSimulado.mockReset();
    tableroSimulado.mockReset();
    asignarSimulado.mockReset();
    despachoSimulado.mockResolvedValue(despacho());
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('datos', function () {
    it('separa sin asignar de asignados, con su conteo y sin precios', async function () {
      await abrir();

      expect(grupo('Sin asignar')).toHaveAccessibleName('Sin asignar (1)');
      expect(grupo('Asignados')).toHaveAccessibleName('Asignados (2)');
      expect(
        within(grupo('Sin asignar')).getByRole('listitem', { name: 'Pedido #22' }),
      ).toBeInTheDocument();
      expect(
        within(grupo('Asignados')).getByRole('listitem', { name: 'Pedido #15' }),
      ).toBeInTheDocument();
      expect(
        within(grupo('Asignados')).getByRole('listitem', { name: 'Pedido #16' }),
      ).toBeInTheDocument();
      expect(tarjeta(22)).toHaveTextContent('Cliente 22');
      expect(tarjeta(22)).toHaveTextContent('Calle 22 # 5-20');
      expect(tarjeta(22)).toHaveTextContent('IndicacionesPortón verde');
      expect(tarjeta(22)).toHaveTextContent('2 ×Escoba plástica');
      expect(screen.getByRole('main').textContent).not.toMatch(/\$|precio|costo|total/i);
      expect(tableroSimulado).not.toHaveBeenCalled();
    });

    it('un pedido sin asignar ofrece elegir repartidor y Asignar empieza deshabilitado', async function () {
      await abrir();

      const control = selector(22);
      expect(control).toHaveAccessibleName('Repartidor');
      expect(control).toHaveValue('');
      expect(
        within(control)
          .getAllByRole('option')
          .map(function (opcion) {
            return opcion.textContent;
          }),
      ).toEqual(['Elige un repartidor', 'Ana Repartidora', 'Beto Mensajero']);
      expect(
        within(tarjeta(22)).getByRole('button', { name: 'Asignar pedido #22' }),
      ).toBeDisabled();
      expect(
        within(tarjeta(22)).queryByRole('button', { name: /^Quitar/ }),
      ).not.toBeInTheDocument();
    });

    it('un pedido asignado y empacado muestra su repartidor con Reasignar y Quitar', async function () {
      await abrir();

      expect(tarjeta(15)).toHaveTextContent('Repartidor: Ana Repartidora');
      expect(selector(15)).toHaveAccessibleName('Cambiar repartidor');
      expect(selector(15)).toHaveValue('4');
      expect(
        within(tarjeta(15)).getByRole('button', { name: 'Reasignar pedido #15' }),
      ).toBeDisabled();
      expect(
        within(tarjeta(15)).getByRole('button', { name: 'Quitar asignación del pedido #15' }),
      ).toBeEnabled();
    });

    it('controles y botones miden al menos 48 px y ocupan el ancho en móvil', async function () {
      await abrir();

      for (const numero of [22, 15]) {
        expect(selector(numero).className).toContain('min-h-12');
        expect(selector(numero).className).toContain('w-full');
        for (const boton of within(tarjeta(numero)).getAllByRole('button')) {
          expect(boton.className).toContain('min-h-12');
        }
      }
    });
  });

  describe('en reparto', function () {
    it('muestra el repartidor sin controles para cambiarlo', async function () {
      await abrir();

      expect(tarjeta(16)).toHaveTextContent('En reparto');
      expect(tarjeta(16)).toHaveTextContent('Repartidor: Beto Mensajero');
      expect(tarjeta(16)).toHaveTextContent('El pedido ya salió a reparto; no se puede cambiar.');
      expect(within(tarjeta(16)).queryByRole('combobox')).not.toBeInTheDocument();
      expect(within(tarjeta(16)).queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('asignar', function () {
    it('envía el repartidor elegido, avisa y actualiza ambos tableros', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      asignarSimulado.mockResolvedValue(respuesta(LIBRE, BETO));
      await abrir();
      despachoSimulado.mockResolvedValue(
        despacho({ sinAsignar: [], asignados: [DE_ANA, asignado(22, 'empacado', BETO)] }),
      );

      await usuario.selectOptions(selector(22), 'Beto Mensajero');
      await usuario.click(screen.getByRole('button', { name: 'Asignar pedido #22' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Pedido #22 asignado a Beto Mensajero',
      );
      expect(asignarSimulado).toHaveBeenCalledTimes(1);
      expect(asignarSimulado).toHaveBeenCalledWith(22, 9);
      await waitFor(function () {
        expect(despachoSimulado).toHaveBeenCalledTimes(2);
      });
      expect(
        await within(grupo('Asignados')).findByRole('listitem', { name: 'Pedido #22' }),
      ).toHaveTextContent('Repartidor: Beto Mensajero');
      expect(grupo('Sin asignar')).toHaveAccessibleName('Sin asignar (0)');
      const filtros = invalidar.mock.calls.map(function ([filtro]) {
        return filtro;
      });
      expect(
        filtros.some(function (filtro) {
          return (
            filtro?.predicate?.({ queryKey: clavesVentas.tableroEntregas } as never) === true &&
            filtro.predicate({ queryKey: clavesVentas.despachoEntregas } as never) === true
          );
        }),
      ).toBe(true);
    });
  });

  describe('reasignar', function () {
    it('cambia a otro repartidor y avisa la reasignación', async function () {
      const usuario = userEvent.setup();
      asignarSimulado.mockResolvedValue(respuesta(DE_ANA, BETO));
      await abrir();
      despachoSimulado.mockResolvedValue(
        despacho({ asignados: [asignado(15, 'empacado', BETO), EN_REPARTO] }),
      );
      const reasignar = within(tarjeta(15)).getByRole('button', { name: 'Reasignar pedido #15' });

      await usuario.selectOptions(selector(15), 'Beto Mensajero');
      expect(reasignar).toBeEnabled();
      await usuario.click(reasignar);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Pedido #15 reasignado a Beto Mensajero',
      );
      expect(asignarSimulado).toHaveBeenCalledWith(15, 9);
      await waitFor(function () {
        expect(tarjeta(15)).toHaveTextContent('Repartidor: Beto Mensajero');
      });
      expect(selector(15)).toHaveValue('9');
    });

    it('si el repartidor actual ya no es elegible lo marca como no disponible', async function () {
      const antiguo = { id: 30, nombre: 'Carlos Retirado' };
      despachoSimulado.mockResolvedValue(
        despacho({ asignados: [asignado(15, 'empacado', antiguo)] }),
      );
      await abrir();

      expect(selector(15)).toHaveValue('30');
      expect(
        within(selector(15)).getByRole('option', { name: 'Carlos Retirado (no disponible)' }),
      ).toBeInTheDocument();
    });
  });

  describe('quitar asignación', function () {
    it('envía null, avisa y el pedido vuelve a sin asignar', async function () {
      const usuario = userEvent.setup();
      asignarSimulado.mockResolvedValue(respuesta(DE_ANA, null));
      await abrir();
      despachoSimulado.mockResolvedValue(
        despacho({ sinAsignar: [LIBRE, DE_ANA], asignados: [EN_REPARTO] }),
      );

      await usuario.click(screen.getByRole('button', { name: 'Quitar asignación del pedido #15' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'El pedido #15 quedó sin asignar',
      );
      expect(asignarSimulado).toHaveBeenCalledTimes(1);
      expect(asignarSimulado).toHaveBeenCalledWith(15, null);
      expect(
        await within(grupo('Sin asignar')).findByRole('listitem', { name: 'Pedido #15' }),
      ).toBeInTheDocument();
      expect(selector(15)).toHaveValue('');
    });
  });

  describe('envíos duplicados', function () {
    it('doble clic en Asignar envía una sola vez y bloquea la tarjeta mientras espera', async function () {
      const usuario = userEvent.setup();
      const espera = pendiente<PedidoAsignacion>();
      asignarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      await usuario.selectOptions(selector(22), 'Ana Repartidora');
      const boton = screen.getByRole('button', { name: 'Asignar pedido #22' });

      await usuario.dblClick(boton);
      await usuario.click(boton);

      expect(boton).toBeDisabled();
      expect(boton).toHaveTextContent('Guardando…');
      expect(selector(22)).toBeDisabled();
      expect(asignarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver(respuesta(LIBRE, ANA));
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Pedido #22 asignado a Ana Repartidora',
      );
      expect(asignarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos clics en el mismo instante envían una sola vez', async function () {
      const espera = pendiente<PedidoAsignacion>();
      asignarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      const quitar = screen.getByRole('button', { name: 'Quitar asignación del pedido #15' });

      fireEvent.click(quitar);
      fireEvent.click(quitar);

      await waitFor(function () {
        expect(asignarSimulado).toHaveBeenCalled();
      });
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(asignarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver(respuesta(DE_ANA, null));
      await screen.findByRole('status');
    });

    it('mientras quita la asignación no permite reasignar', async function () {
      const usuario = userEvent.setup();
      const espera = pendiente<PedidoAsignacion>();
      asignarSimulado.mockReturnValue(espera.promesa);
      await abrir();
      await usuario.selectOptions(selector(15), 'Beto Mensajero');

      await usuario.dblClick(
        screen.getByRole('button', { name: 'Quitar asignación del pedido #15' }),
      );

      expect(screen.getByRole('button', { name: 'Reasignar pedido #15' })).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'Quitar asignación del pedido #15' }),
      ).toBeDisabled();
      expect(asignarSimulado).toHaveBeenCalledTimes(1);
      expect(asignarSimulado).toHaveBeenCalledWith(15, null);
      espera.resolver(respuesta(DE_ANA, null));
      await screen.findByRole('status');
    });
  });

  describe('errores', function () {
    it('un 409 informa el error y actualiza el despacho, que deja el pedido en reparto sin controles', async function () {
      const usuario = userEvent.setup();
      asignarSimulado.mockRejectedValue(
        new ErrorApi(409, [
          'No se puede cambiar el repartidor de un pedido que ya está en reparto',
        ]),
      );
      await abrir();
      despachoSimulado.mockResolvedValue(
        despacho({ asignados: [asignado(15, 'en_reparto', ANA), EN_REPARTO] }),
      );

      await usuario.click(screen.getByRole('button', { name: 'Quitar asignación del pedido #15' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No se pudo cambiar el repartidor del pedido #15: No se puede cambiar el repartidor de un pedido que ya está en reparto',
      );
      await waitFor(function () {
        expect(despachoSimulado).toHaveBeenCalledTimes(2);
      });
      await waitFor(function () {
        expect(within(tarjeta(15)).queryByRole('button')).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('si otra persona reasignó el pedido, el 409 refresca la elección con el repartidor nuevo', async function () {
      const usuario = userEvent.setup();
      asignarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Solo se puede asignar repartidor a pedidos empacados']),
      );
      await abrir();
      despachoSimulado.mockResolvedValue(
        despacho({ asignados: [asignado(15, 'empacado', BETO), EN_REPARTO] }),
      );

      await usuario.click(screen.getByRole('button', { name: 'Quitar asignación del pedido #15' }));

      await waitFor(function () {
        expect(tarjeta(15)).toHaveTextContent('Repartidor: Beto Mensajero');
      });
      expect(selector(15)).toHaveValue('9');
      expect(screen.getByRole('button', { name: 'Reasignar pedido #15' })).toBeDisabled();
    });

    it('un 400 por repartidor no elegible también actualiza el despacho', async function () {
      const usuario = userEvent.setup();
      asignarSimulado.mockRejectedValue(
        new ErrorApi(400, ['El usuario elegido no está activo o no puede hacer entregas']),
      );
      await abrir();
      despachoSimulado.mockResolvedValue(despacho({ repartidores: [ANA] }));

      await usuario.selectOptions(selector(22), 'Beto Mensajero');
      await usuario.click(screen.getByRole('button', { name: 'Asignar pedido #22' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El usuario elegido no está activo o no puede hacer entregas',
      );
      await waitFor(function () {
        expect(
          within(selector(22)).queryByRole('option', { name: 'Beto Mensajero' }),
        ).not.toBeInTheDocument();
      });
    });

    it('otro error informa sin actualizar y conserva la elección para reintentar', async function () {
      const usuario = userEvent.setup();
      asignarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce(respuesta(LIBRE, BETO));
      await abrir();
      await usuario.selectOptions(selector(22), 'Beto Mensajero');

      await usuario.click(screen.getByRole('button', { name: 'Asignar pedido #22' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Error del servidor');
      expect(despachoSimulado).toHaveBeenCalledTimes(1);
      expect(selector(22)).toHaveValue('9');
      const reintentar = screen.getByRole('button', { name: 'Asignar pedido #22' });
      expect(reintentar).toBeEnabled();

      await usuario.click(reintentar);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Pedido #22 asignado a Beto Mensajero',
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(asignarSimulado).toHaveBeenCalledTimes(2);
    });

    it('sin repartidores elegibles deshabilita la elección y lo explica', async function () {
      despachoSimulado.mockResolvedValue(despacho({ repartidores: [] }));
      await abrir();

      expect(selector(22)).toBeDisabled();
      expect(selector(22)).toHaveAccessibleDescription('No hay repartidores disponibles');
      expect(screen.getByRole('button', { name: 'Asignar pedido #22' })).toBeDisabled();
    });

    it('si falla la consulta muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      despachoSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      renderizarComo(ENCARGADA, '/entregas');

      const alerta = await screen.findByRole('alert');
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Sin asignar' })).toBeInTheDocument();
      expect(despachoSimulado).toHaveBeenCalledTimes(2);
    });
  });
});
