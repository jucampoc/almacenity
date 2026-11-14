import type { ClienteFiltroPedidos } from '@almacenity/tipos';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ErrorApi } from '../../api/cliente';
import { buscarClientesPedidos, obtenerClientePedido } from '../../api/ventas';
import { SelectorClientePedido } from './SelectorClientePedido';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, buscarClientesPedidos: vi.fn(), obtenerClientePedido: vi.fn() };
});

const buscarSimulado = vi.mocked(buscarClientesPedidos);
const obtenerSimulado = vi.mocked(obtenerClientePedido);
const ESQUINA: ClienteFiltroPedidos = { id: 4, nombre: 'Tienda La Esquina' };
const ESQUINERA: ClienteFiltroPedidos = { id: 9, nombre: 'Esquinera del Sur' };
const MENSAJE_ERROR_NOMBRE = 'No se pudo cargar el nombre del cliente';

interface PropiedadesEnvoltorio {
  inicial: number | undefined;
  alCambiar: (clienteId: number | undefined) => void;
}

function Envoltorio({ inicial, alCambiar }: PropiedadesEnvoltorio) {
  const [clienteId, asignarClienteId] = useState(inicial);
  return (
    <SelectorClientePedido
      clienteId={clienteId}
      alCambiar={function (id) {
        alCambiar(id);
        asignarClienteId(id);
      }}
    />
  );
}

function renderizar(inicial?: number) {
  const alCambiar = vi.fn();
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <Envoltorio inicial={inicial} alCambiar={alCambiar} />
    </QueryClientProvider>,
  );
  return alCambiar;
}

function campo() {
  return screen.getByLabelText('Cliente');
}

describe('SelectorClientePedido', function () {
  beforeEach(function () {
    buscarSimulado.mockReset();
    obtenerSimulado.mockReset();
    buscarSimulado.mockResolvedValue([ESQUINA, ESQUINERA]);
    obtenerSimulado.mockResolvedValue(ESQUINA);
  });

  describe('búsqueda', function () {
    it('sin texto no consulta ni muestra resultados', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await usuario.type(campo(), '   ');
      await new Promise(function (resolver) {
        setTimeout(resolver, 400);
      });

      expect(buscarSimulado).not.toHaveBeenCalled();
      expect(screen.queryByRole('list', { name: 'Clientes encontrados' })).not.toBeInTheDocument();
      expect(screen.queryByText('Ningún cliente coincide')).not.toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('busca el texto recortado tras una espera breve y una sola vez', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await usuario.type(campo(), '  esq  ');

      expect(buscarSimulado).not.toHaveBeenCalled();
      await screen.findByRole('list', { name: 'Clientes encontrados' });
      expect(buscarSimulado).toHaveBeenCalledTimes(1);
      expect(buscarSimulado).toHaveBeenCalledWith({ busqueda: 'esq' });
    });

    it('muestra los resultados solo con su nombre', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await usuario.type(campo(), 'esq');

      const lista = await screen.findByRole('list', { name: 'Clientes encontrados' });
      expect(
        within(lista)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.textContent;
          }),
      ).toEqual(['Tienda La Esquina', 'Esquinera del Sur']);
      expect(lista.textContent).toBe('Tienda La EsquinaEsquinera del Sur');
    });

    it('sin coincidencias lo indica', async function () {
      const usuario = userEvent.setup();
      buscarSimulado.mockResolvedValue([]);
      renderizar();

      await usuario.type(campo(), 'xyz');

      expect(await screen.findByText('Ningún cliente coincide')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Clientes encontrados' })).not.toBeInTheDocument();
    });

    it('si la búsqueda falla muestra el error y Reintentar vuelve a buscar', async function () {
      const usuario = userEvent.setup();
      buscarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      renderizar();

      await usuario.type(campo(), 'esq');

      expect(await screen.findByText('Error del servidor')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Clientes encontrados' })).toBeInTheDocument();
      expect(screen.queryByText('Error del servidor')).not.toBeInTheDocument();
      expect(buscarSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('selección', function () {
    it('elegir un cliente entrega su id y lo muestra sin volver a consultarlo', async function () {
      const usuario = userEvent.setup();
      const alCambiar = renderizar();
      await usuario.type(campo(), 'esq');

      await usuario.click(await screen.findByRole('button', { name: 'Tienda La Esquina' }));

      expect(alCambiar).toHaveBeenCalledWith(4);
      expect(screen.getByText('Tienda La Esquina')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Cliente')).not.toBeInTheDocument();
      expect(obtenerSimulado).not.toHaveBeenCalled();
    });

    it('Quitar cliente entrega undefined y vuelve al buscador vacío', async function () {
      const usuario = userEvent.setup();
      const alCambiar = renderizar(4);
      await screen.findByText('Tienda La Esquina');

      await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

      expect(alCambiar).toHaveBeenCalledWith(undefined);
      expect(campo()).toHaveValue('');
    });
  });

  describe('hidratación por id', function () {
    it('con un clienteId muestra la carga y luego el nombre resuelto', async function () {
      let resolver: (cliente: ClienteFiltroPedidos) => void = function () {};
      obtenerSimulado.mockReturnValue(
        new Promise(function (resolucion) {
          resolver = resolucion;
        }),
      );
      const alCambiar = renderizar(4);

      expect(screen.getByRole('status')).toHaveTextContent('Cargando cliente…');
      expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();

      resolver(ESQUINA);

      expect(await screen.findByText('Tienda La Esquina')).toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledWith(4);
      expect(alCambiar).not.toHaveBeenCalled();
      expect(buscarSimulado).not.toHaveBeenCalled();
    });

    it('si el id responde 404 quita el filtro', async function () {
      obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['El cliente no existe']));
      const alCambiar = renderizar(99);

      await waitFor(function () {
        expect(alCambiar).toHaveBeenCalledWith(undefined);
      });
      expect(alCambiar).not.toHaveBeenCalledWith(expect.any(Number));
      expect(campo()).toBeInTheDocument();
      expect(screen.queryByText(MENSAJE_ERROR_NOMBRE)).not.toBeInTheDocument();
    });

    it('ante otro error conserva el filtro y Reintentar resuelve el nombre', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValueOnce(new ErrorApi(503, ['Servicio no disponible']));
      const alCambiar = renderizar(4);

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_ERROR_NOMBRE);
      expect(alCambiar).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByText('Tienda La Esquina')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledTimes(2);
      expect(alCambiar).not.toHaveBeenCalled();
    });

    it('ante otro error también permite quitar el filtro', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValue(new ErrorApi(500, ['Error del servidor']));
      const alCambiar = renderizar(4);
      await screen.findByText(MENSAJE_ERROR_NOMBRE);

      await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

      expect(alCambiar).toHaveBeenCalledWith(undefined);
      expect(campo()).toBeInTheDocument();
    });
  });
});
