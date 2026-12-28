import type { ClienteFiltroPedidos } from '@almacenity/tipos';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ErrorApi } from '../../api/cliente';
import { buscarClientesPedidos, obtenerClientePedido } from '../../api/ventas';
import { SelectorClientePedido } from './SelectorClientePedido';
import { consultarEstado, obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, buscarClientesPedidos: vi.fn(), obtenerClientePedido: vi.fn() };
});

const buscarSimulado = vi.mocked(buscarClientesPedidos);
const obtenerSimulado = vi.mocked(obtenerClientePedido);
const ESQUINA: ClienteFiltroPedidos = { id: 4, nombre: 'Tienda La Esquina' };
const ESQUINERA: ClienteFiltroPedidos = { id: 9, nombre: 'Esquinera del Sur' };
const MENSAJE_ERROR_NOMBRE = 'No se pudo cargar el nombre del cliente';
const ETIQUETA = 'Buscar cliente o pedido';

interface PropiedadesEnvoltorio {
  inicial: number | undefined;
  alCambiar: (clienteId: number | undefined) => void;
  alIrAPedido: (numero: number) => void;
  permiteClientes: boolean;
}

function Envoltorio({ inicial, alCambiar, alIrAPedido, permiteClientes }: PropiedadesEnvoltorio) {
  const [clienteId, asignarClienteId] = useState(inicial);
  return (
    <SelectorClientePedido
      clienteId={clienteId}
      alCambiar={function (id) {
        alCambiar(id);
        asignarClienteId(id);
      }}
      alIrAPedido={alIrAPedido}
      permiteClientes={permiteClientes}
    />
  );
}

function renderizar(inicial?: number, permiteClientes = true) {
  const alCambiar = vi.fn();
  const alIrAPedido = vi.fn();
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <Envoltorio
        inicial={inicial}
        alCambiar={alCambiar}
        alIrAPedido={alIrAPedido}
        permiteClientes={permiteClientes}
      />
    </QueryClientProvider>,
  );
  return { alCambiar, alIrAPedido };
}

function campo() {
  return screen.getByLabelText(ETIQUETA);
}

function esperar(ms: number) {
  return new Promise(function (resolver) {
    setTimeout(resolver, ms);
  });
}

describe('SelectorClientePedido', function () {
  beforeEach(function () {
    buscarSimulado.mockReset();
    obtenerSimulado.mockReset();
    buscarSimulado.mockResolvedValue([ESQUINA, ESQUINERA]);
    obtenerSimulado.mockResolvedValue(ESQUINA);
  });

  describe('búsqueda de clientes', function () {
    it('sin texto no consulta ni muestra opciones', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await usuario.type(campo(), '   ');
      await esperar(400);

      expect(buscarSimulado).not.toHaveBeenCalled();
      expect(screen.queryByRole('list', { name: 'Clientes encontrados' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Ir al pedido/ })).not.toBeInTheDocument();
    });

    it('busca el texto recortado tras una espera breve y una sola vez', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await usuario.type(campo(), '  esq  ');

      expect(buscarSimulado).not.toHaveBeenCalled();
      const lista = await screen.findByRole('list', { name: 'Clientes encontrados' });
      expect(buscarSimulado).toHaveBeenCalledTimes(1);
      expect(buscarSimulado).toHaveBeenCalledWith({ busqueda: 'esq' });
      expect(lista.textContent).toBe('Tienda La EsquinaEsquinera del Sur');
      expect(screen.queryByRole('button', { name: /^Ir al pedido/ })).not.toBeInTheDocument();
    });

    it('sin coincidencias lo indica', async function () {
      const usuario = userEvent.setup();
      buscarSimulado.mockResolvedValue([]);
      renderizar();

      await usuario.type(campo(), 'xyz');

      expect(await screen.findByText('Ningún cliente coincide')).toBeInTheDocument();
    });

    it('si la búsqueda falla muestra el error y Reintentar vuelve a buscar', async function () {
      const usuario = userEvent.setup();
      buscarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      renderizar();

      await usuario.type(campo(), 'esq');

      expect(await screen.findByText('Error del servidor')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Clientes encontrados' })).toBeInTheDocument();
      expect(buscarSimulado).toHaveBeenCalledTimes(2);
    });
  });

  describe('selección y borrado del cliente', function () {
    it('elegir un cliente entrega su id, lo muestra en el campo y no vuelve a consultarlo', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar();
      await usuario.type(campo(), 'esq');

      await usuario.click(await screen.findByRole('button', { name: 'Tienda La Esquina' }));

      expect(alCambiar).toHaveBeenCalledWith(4);
      expect(campo()).toHaveValue('Tienda La Esquina');
      expect(screen.queryByRole('list', { name: 'Clientes encontrados' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();
      expect(obtenerSimulado).not.toHaveBeenCalled();
      await esperar(400);
      expect(buscarSimulado).toHaveBeenCalledTimes(1);
    });

    it('borrar el campo quita el filtro de cliente', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });

      await usuario.clear(campo());

      expect(alCambiar).toHaveBeenCalledTimes(1);
      expect(alCambiar).toHaveBeenCalledWith(undefined);
      expect(campo()).toHaveValue('');
      expect(campo()).toHaveFocus();
      expect(screen.queryByRole('button', { name: 'Quitar cliente' })).not.toBeInTheDocument();
    });

    it('editar el texto sin vaciarlo conserva el filtro hasta elegir otro cliente', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });

      await usuario.clear(campo());
      alCambiar.mockClear();
      await usuario.type(campo(), 'esqui');
      await usuario.click(await screen.findByRole('button', { name: 'Esquinera del Sur' }));

      expect(alCambiar).toHaveBeenCalledWith(9);
      expect(campo()).toHaveValue('Esquinera del Sur');
    });

    it('al editar el texto indica qué cliente sigue filtrando hasta elegir otro', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });
      expect(screen.queryByText(/Sigue filtrando por/)).not.toBeInTheDocument();
      expect(campo()).not.toHaveAccessibleDescription();

      await usuario.type(campo(), ' x');

      expect(screen.getByText(/Sigue filtrando por/)).toHaveTextContent(
        'Sigue filtrando por Tienda La Esquina',
      );
      expect(campo()).toHaveAccessibleDescription('Sigue filtrando por Tienda La Esquina');
      expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();
      expect(alCambiar).not.toHaveBeenCalled();

      await usuario.clear(campo());
      await usuario.type(campo(), 'esqui');
      expect(screen.queryByText(/Sigue filtrando por/)).not.toBeInTheDocument();
      expect(alCambiar).toHaveBeenLastCalledWith(undefined);
    });

    it('el aviso desaparece al elegir otro cliente', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });

      await usuario.type(campo(), '{Backspace}{Backspace}');
      expect(screen.getByText(/Sigue filtrando por/)).toHaveTextContent(
        'Sigue filtrando por Tienda La Esquina',
      );
      await usuario.clear(campo());
      await usuario.type(campo(), 'sur');
      await usuario.click(await screen.findByRole('button', { name: 'Esquinera del Sur' }));

      expect(alCambiar).toHaveBeenLastCalledWith(9);
      expect(campo()).toHaveValue('Esquinera del Sur');
      expect(screen.queryByText(/Sigue filtrando por/)).not.toBeInTheDocument();
    });

    it('durante la edición con un número también conserva el aviso', async function () {
      const usuario = userEvent.setup();
      renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });

      await usuario.type(campo(), '{Control>}a{/Control}15');

      expect(campo()).toHaveValue('15');
      expect(screen.getByRole('button', { name: 'Ir al pedido #15' })).toBeInTheDocument();
      expect(screen.getByText(/Sigue filtrando por/)).toHaveTextContent(
        'Sigue filtrando por Tienda La Esquina',
      );
    });

    it('Quitar cliente entrega undefined y vacía el campo', async function () {
      const usuario = userEvent.setup();
      const { alCambiar } = renderizar(4);
      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });

      await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

      expect(alCambiar).toHaveBeenCalledWith(undefined);
      expect(campo()).toHaveValue('');
    });
  });

  describe('ir al pedido', function () {
    it('un número muestra la opción explícita sin navegar mientras se escribe', async function () {
      const usuario = userEvent.setup();
      const { alIrAPedido } = renderizar();

      await usuario.type(campo(), '#12');

      expect(screen.getByRole('button', { name: 'Ir al pedido #12' })).toBeInTheDocument();
      await esperar(400);
      expect(alIrAPedido).not.toHaveBeenCalled();
      expect(buscarSimulado).not.toHaveBeenCalled();
    });

    it('elegir la opción navega al pedido', async function () {
      const usuario = userEvent.setup();
      const { alIrAPedido, alCambiar } = renderizar();
      await usuario.type(campo(), '15');

      await usuario.click(screen.getByRole('button', { name: 'Ir al pedido #15' }));

      expect(alIrAPedido).toHaveBeenCalledTimes(1);
      expect(alIrAPedido).toHaveBeenCalledWith(15);
      expect(alCambiar).not.toHaveBeenCalled();
    });

    it('Enter con un número navega al pedido', async function () {
      const usuario = userEvent.setup();
      const { alIrAPedido } = renderizar();

      await usuario.type(campo(), ' 7 {Enter}');

      expect(alIrAPedido).toHaveBeenCalledTimes(1);
      expect(alIrAPedido).toHaveBeenCalledWith(7);
    });

    it.each(['0', '2147483648'])('el número %s no ofrece la opción', async function (numero) {
      const usuario = userEvent.setup();
      const { alIrAPedido } = renderizar();

      await usuario.type(campo(), `${numero}{Enter}`);

      expect(screen.queryByRole('button', { name: /^Ir al pedido/ })).not.toBeInTheDocument();
      expect(alIrAPedido).not.toHaveBeenCalled();
    });

    it('Enter con texto de cliente no navega', async function () {
      const usuario = userEvent.setup();
      const { alIrAPedido } = renderizar();

      await usuario.type(campo(), 'esq{Enter}');

      expect(alIrAPedido).not.toHaveBeenCalled();
    });

    it('sin permiso de clientes solo ofrece ir al pedido y no busca clientes', async function () {
      const usuario = userEvent.setup();
      const { alIrAPedido } = renderizar(undefined, false);
      const entrada = screen.getByLabelText('Ir al pedido #');

      await usuario.type(entrada, 'esq');
      await esperar(400);

      expect(screen.getByText('Escribe un número de pedido')).toBeInTheDocument();
      expect(buscarSimulado).not.toHaveBeenCalled();

      await usuario.clear(entrada);
      await usuario.type(entrada, '12{Enter}');

      expect(alIrAPedido).toHaveBeenCalledWith(12);
    });
  });

  describe('hidratación por id', function () {
    it('con un clienteId muestra la carga y luego el nombre en el campo', async function () {
      let resolver: (cliente: ClienteFiltroPedidos) => void = function () {};
      obtenerSimulado.mockReturnValue(
        new Promise(function (resolucion) {
          resolver = resolucion;
        }),
      );
      const { alCambiar } = renderizar(4);

      expect(obtenerEstado()).toHaveTextContent('Cargando cliente…');

      resolver(ESQUINA);

      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });
      expect(consultarEstado()).not.toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledWith(4);
      expect(alCambiar).not.toHaveBeenCalled();
      expect(buscarSimulado).not.toHaveBeenCalled();
    });

    it('si el id responde 404 quita el filtro', async function () {
      obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['El cliente no existe']));
      const { alCambiar } = renderizar(99);

      await waitFor(function () {
        expect(alCambiar).toHaveBeenCalledWith(undefined);
      });
      expect(alCambiar).not.toHaveBeenCalledWith(expect.any(Number));
      expect(screen.queryByText(MENSAJE_ERROR_NOMBRE)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Quitar cliente' })).not.toBeInTheDocument();
    });

    it('ante otro error conserva el filtro y Reintentar resuelve el nombre', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValueOnce(new ErrorApi(503, ['Servicio no disponible']));
      const { alCambiar } = renderizar(4);

      expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_ERROR_NOMBRE);
      expect(alCambiar).not.toHaveBeenCalled();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      await waitFor(function () {
        expect(campo()).toHaveValue('Tienda La Esquina');
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(alCambiar).not.toHaveBeenCalled();
    });

    it('ante otro error también permite quitar el filtro', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValue(new ErrorApi(500, ['Error del servidor']));
      const { alCambiar } = renderizar(4);
      const alerta = await screen.findByRole('alert');
      expect(within(alerta).getByText(MENSAJE_ERROR_NOMBRE)).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

      expect(alCambiar).toHaveBeenCalledWith(undefined);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
