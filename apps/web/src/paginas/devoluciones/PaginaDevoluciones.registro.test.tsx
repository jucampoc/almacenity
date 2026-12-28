import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  DetalleDevolucion,
  OpcionPedidoDevolucion,
  PaginaPedidosParaDevolucion,
  PedidoParaDevolucion,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  clavesVentas,
  buscarPedidosParaDevolucion,
  listarDevoluciones,
  obtenerPedidoParaDevolucion,
  registrarDevolucion,
} from '../../api/ventas';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { rutas } from '../../rutas/enrutador';
import { ContextoSesion } from '../../sesion/contexto';
import { obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarDevoluciones: vi.fn(),
    obtenerPedidoParaDevolucion: vi.fn(),
    buscarPedidosParaDevolucion: vi.fn(),
    registrarDevolucion: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarDevoluciones);
const buscarSimulado = vi.mocked(obtenerPedidoParaDevolucion);
const buscarClientesSimulado = vi.mocked(buscarPedidosParaDevolucion);
const registrarSimulado = vi.mocked(registrarDevolucion);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const ESCOBA = 'Escoba plástica';
const TOALLA = 'Toalla de baño (Azul)';

function crearPedido(disponibleEscoba = 2): PedidoParaDevolucion {
  return {
    numero: 15,
    fecha: '2026-11-01T15:00:00.000Z',
    fechaEntrega: '2026-11-03T15:00:00.000Z',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    lineas: [
      {
        pedidoDetalleId: 900,
        varianteId: 1,
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        codigoVariante: null,
        cantidadVendida: 3,
        cantidadDisponible: disponibleEscoba,
      },
      {
        pedidoDetalleId: 901,
        varianteId: 8,
        codigo: 'P-007',
        nombre: 'Toalla de baño',
        variante: 'Azul',
        codigoVariante: 'T-AZ',
        cantidadVendida: 2,
        cantidadDisponible: 0,
      },
    ],
  };
}

function crearDevolucion(id: number, cantidad: number): DetalleDevolucion {
  return {
    id,
    fecha: '2026-11-15T15:00:00.000Z',
    estado: 'pendiente',
    cantidad,
    motivo: 'Mango quebrado',
    montoCredito: 0,
    fotos: [],
    pedido: { numero: 15, estado: 'entregado' },
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    linea: {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      codigoVariante: null,
      cantidadPedida: 3,
      precioUnitario: 9900,
    },
    resolucion: null,
  };
}

function renderizar() {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(rutas, { initialEntries: ['/devoluciones'] });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario: ENCARGADA })}>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return clienteConsultas;
}

function panel() {
  return screen.getByRole('region', { name: 'Registrar devolución' });
}

async function abrirPanel(usuario: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('heading', { level: 1, name: 'Devoluciones' });
  await usuario.click(screen.getByRole('button', { name: 'Registrar devolución' }));
  return panel();
}

async function buscarPedido(usuario: ReturnType<typeof userEvent.setup>, texto: string) {
  const zona = await abrirPanel(usuario);
  await usuario.type(within(zona).getByLabelText('Número de pedido o cliente'), texto);
  await usuario.click(within(zona).getByRole('button', { name: 'Buscar pedido' }));
  return zona;
}

function linea(nombre: string) {
  return within(screen.getByRole('list', { name: 'Líneas del pedido' })).getByRole('listitem', {
    name: nombre,
  });
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('region', { name: 'Pedido #15' });
  await usuario.click(
    within(linea(ESCOBA)).getByRole('button', { name: `Registrar devolución de ${ESCOBA}` }),
  );
  return screen.getByRole('form', { name: `Devolución de ${ESCOBA}` });
}

async function llenar(
  usuario: ReturnType<typeof userEvent.setup>,
  form: HTMLElement,
  cantidad: string,
  motivo: string,
) {
  const campoCantidad = within(form).getByLabelText('Cantidad a devolver');
  await usuario.clear(campoCantidad);
  await usuario.type(campoCantidad, cantidad);
  const campoMotivo = within(form).getByLabelText('Motivo');
  await usuario.clear(campoMotivo);
  await usuario.type(campoMotivo, motivo);
}

describe('PaginaDevoluciones: registrar devolución', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    buscarSimulado.mockReset();
    buscarClientesSimulado.mockReset();
    registrarSimulado.mockReset();
    listarSimulado.mockResolvedValue({
      devoluciones: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    buscarSimulado.mockResolvedValue(crearPedido());
    registrarSimulado.mockResolvedValue(crearDevolucion(41, 2));
  });

  describe('consulta del pedido', function () {
    it('busca el número escrito y muestra las líneas con lo disponible', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await buscarPedido(usuario, ' #15 ');

      const pedido = await screen.findByRole('region', { name: 'Pedido #15' });
      expect(buscarSimulado).toHaveBeenCalledTimes(1);
      expect(buscarSimulado).toHaveBeenCalledWith(15);
      expect(pedido).toHaveTextContent('Tienda La Esquina');
      expect(linea(ESCOBA)).toHaveTextContent('Disponibles 2 de 3 vendidas');
      expect(
        within(linea(ESCOBA)).getByRole('button', { name: `Registrar devolución de ${ESCOBA}` }),
      ).toBeInTheDocument();
      expect(linea(TOALLA)).toHaveTextContent('Disponibles 0 de 2 vendidas');
      expect(linea(TOALLA)).toHaveTextContent('Sin unidades disponibles para devolver');
      expect(within(linea(TOALLA)).queryByRole('button')).not.toBeInTheDocument();
    });

    it.each([
      ['0', 'Escribe un número de pedido válido'],
      ['1.5', 'Escribe un número de pedido válido'],
      ['#', 'Escribe un número de pedido válido'],
      ['', 'Escribe un número de pedido o el nombre del cliente'],
      ['   ', 'Escribe un número de pedido o el nombre del cliente'],
    ])('con "%s" indica el error y no consulta', async function (texto, mensajeEsperado) {
      const usuario = userEvent.setup();
      renderizar();
      const zona = await abrirPanel(usuario);

      if (texto) {
        await usuario.type(within(zona).getByLabelText('Número de pedido o cliente'), texto);
      }
      await usuario.click(within(zona).getByRole('button', { name: 'Buscar pedido' }));
      await new Promise(function (resolver) {
        setTimeout(resolver, 400);
      });

      expect(within(zona).getByText(mensajeEsperado)).toBeInTheDocument();
      expect(buscarSimulado).not.toHaveBeenCalled();
      expect(buscarClientesSimulado).not.toHaveBeenCalled();
    });

    it.each([
      [404, 'El pedido no existe'],
      [409, 'Solo se pueden registrar devoluciones de pedidos entregados'],
    ])('muestra el error %s de la consulta', async function (estado, mensaje) {
      const usuario = userEvent.setup();
      buscarSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
      renderizar();

      const zona = await buscarPedido(usuario, '15');

      expect(await within(zona).findByRole('alert')).toHaveTextContent(mensaje);
      expect(screen.queryByRole('region', { name: 'Pedido #15' })).not.toBeInTheDocument();
    });
  });

  describe('validación', function () {
    it('limita la cantidad a lo disponible y exige un motivo, sin enviar', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await buscarPedido(usuario, '15');
      const form = await abrirFormulario(usuario);
      expect(within(form).getByText('Disponibles 2 de 3 vendidas')).toBeInTheDocument();

      await llenar(usuario, form, '3', 'ab');
      await usuario.click(within(form).getByRole('button', { name: 'Registrar devolución' }));

      expect(within(form).getByText('Escribe una cantidad entera entre 1 y 2')).toBeInTheDocument();
      expect(
        within(form).getByText('Escribe un motivo de entre 3 y 500 caracteres'),
      ).toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });
  });

  describe('error de cantidad', function () {
    it('muestra el 409 en el formulario, conserva lo escrito y permite corregir', async function () {
      const usuario = userEvent.setup();
      registrarSimulado
        .mockRejectedValueOnce(
          new ErrorApi(409, ['Solo se puede devolver 1 unidad más de esta línea (se vendieron 3)']),
        )
        .mockResolvedValueOnce(crearDevolucion(42, 1));
      renderizar();
      await buscarPedido(usuario, '15');
      const form = await abrirFormulario(usuario);
      await llenar(usuario, form, '2', 'Mango quebrado');

      await usuario.click(within(form).getByRole('button', { name: 'Registrar devolución' }));

      expect(await within(form).findByRole('alert')).toHaveTextContent(
        'Solo se puede devolver 1 unidad más de esta línea (se vendieron 3)',
      );
      expect(within(form).getByLabelText('Cantidad a devolver')).toHaveValue('2');
      expect(within(form).getByLabelText('Motivo')).toHaveValue('Mango quebrado');
      expect(screen.getByRole('region', { name: 'Pedido #15' })).toBeInTheDocument();

      await llenar(usuario, form, '1', 'Mango quebrado');
      await usuario.click(within(form).getByRole('button', { name: 'Registrar devolución' }));

      expect(await screen.findByRole('link', { name: 'Ver devolución #42' })).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenLastCalledWith(15, {
        pedidoDetalleId: 900,
        cantidad: 1,
        motivo: 'Mango quebrado',
      });
    });
  });

  describe('éxito', function () {
    it('registra la línea, ofrece el enlace al detalle y refresca la bandeja y el pedido', async function () {
      const usuario = userEvent.setup();
      const clienteConsultas = renderizar();
      await buscarPedido(usuario, '15');
      const form = await abrirFormulario(usuario);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(1);
      });
      buscarSimulado.mockResolvedValue(crearPedido(0));
      await llenar(usuario, form, '2', '  Mango quebrado  ');

      await usuario.click(within(form).getByRole('button', { name: 'Registrar devolución' }));

      const enlace = await within(linea(ESCOBA)).findByRole('link', {
        name: 'Ver devolución #41',
      });
      expect(enlace).toHaveAttribute('href', '/devoluciones/41');
      expect(obtenerEstado(linea(ESCOBA))).toHaveTextContent(
        'Devolución #41 registrada como pendiente.',
      );
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      expect(registrarSimulado).toHaveBeenCalledWith(15, {
        pedidoDetalleId: 900,
        cantidad: 2,
        motivo: 'Mango quebrado',
      });
      await waitFor(function () {
        expect(buscarSimulado).toHaveBeenCalledTimes(2);
      });
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledTimes(2);
      });
      expect(
        await within(linea(ESCOBA)).findByText('Disponibles 0 de 3 vendidas'),
      ).toBeInTheDocument();
      expect(
        within(linea(ESCOBA)).getByText('Sin unidades disponibles para devolver'),
      ).toBeInTheDocument();
      expect(
        within(linea(ESCOBA)).getByRole('link', { name: 'Ver devolución #41' }),
      ).toBeInTheDocument();
      expect(clienteConsultas.getQueryData(clavesVentas.pedidoParaDevolucion(15))).toEqual(
        crearPedido(0),
      );
    });
  });

  describe('búsqueda por cliente', function () {
    function opcion(numero: number, nombre = 'Tienda La Esquina'): OpcionPedidoDevolucion {
      return { numero, fechaEntrega: '2026-11-03T15:00:00.000Z', cliente: { id: 4, nombre } };
    }

    function paginaOpciones(
      pedidos: OpcionPedidoDevolucion[],
      cambios: Partial<PaginaPedidosParaDevolucion> = {},
    ): PaginaPedidosParaDevolucion {
      return {
        pedidos,
        total: pedidos.length,
        pagina: 1,
        porPagina: 20,
        totalPaginas: pedidos.length > 0 ? 1 : 0,
        ...cambios,
      };
    }

    async function escribir(usuario: ReturnType<typeof userEvent.setup>, texto: string) {
      const zona = await abrirPanel(usuario);
      await usuario.type(within(zona).getByLabelText('Número de pedido o cliente'), texto);
      return zona;
    }

    function esperar(ms: number) {
      return new Promise(function (resolver) {
        setTimeout(resolver, ms);
      });
    }

    beforeEach(function () {
      buscarClientesSimulado.mockResolvedValue(
        paginaOpciones([opcion(15), opcion(9, 'Tienda La Esquina Sur')]),
      );
    });

    it('con letras busca por cliente tras una espera y una sola vez, sin pulsar el botón', async function () {
      const usuario = userEvent.setup();
      renderizar();

      await escribir(usuario, '  esquina  ');

      expect(buscarClientesSimulado).not.toHaveBeenCalled();
      const lista = await screen.findByRole('list', { name: 'Pedidos encontrados' });
      expect(buscarClientesSimulado).toHaveBeenCalledTimes(1);
      expect(buscarClientesSimulado).toHaveBeenCalledWith({ busqueda: 'esquina', pagina: 1 });
      expect(buscarSimulado).not.toHaveBeenCalled();
      expect(
        within(lista)
          .getAllByRole('button')
          .map(function (boton) {
            return boton.getAttribute('aria-label');
          }),
      ).toEqual([
        'Elegir pedido #15 de Tienda La Esquina',
        'Elegir pedido #9 de Tienda La Esquina Sur',
      ]);
    });

    it('con un número no busca por cliente y solo consulta al pulsar Buscar pedido', async function () {
      const usuario = userEvent.setup();
      renderizar();
      const zona = await escribir(usuario, '#15');
      await esperar(400);

      expect(buscarClientesSimulado).not.toHaveBeenCalled();
      expect(buscarSimulado).not.toHaveBeenCalled();

      await usuario.click(within(zona).getByRole('button', { name: 'Buscar pedido' }));

      expect(await screen.findByRole('region', { name: 'Pedido #15' })).toBeInTheDocument();
      expect(buscarSimulado).toHaveBeenCalledWith(15);
      expect(buscarClientesSimulado).not.toHaveBeenCalled();
    });

    it('con letras, Buscar pedido no muestra error de número', async function () {
      const usuario = userEvent.setup();
      renderizar();
      const zona = await escribir(usuario, 'esquina');

      await usuario.click(within(zona).getByRole('button', { name: 'Buscar pedido' }));

      expect(
        within(zona).queryByText('Escribe un número de pedido válido'),
      ).not.toBeInTheDocument();
      expect(await screen.findByRole('list', { name: 'Pedidos encontrados' })).toBeInTheDocument();
      expect(buscarSimulado).not.toHaveBeenCalled();
    });

    it('sin coincidencias lo indica', async function () {
      const usuario = userEvent.setup();
      buscarClientesSimulado.mockResolvedValue(paginaOpciones([]));
      renderizar();

      await escribir(usuario, 'xyz');

      expect(
        await screen.findByText('Ningún pedido entregado coincide con ese cliente'),
      ).toBeInTheDocument();
    });

    it('elegir un pedido carga sus líneas y continúa el registro', async function () {
      const usuario = userEvent.setup();
      renderizar();
      await escribir(usuario, 'esquina');

      await usuario.click(
        await screen.findByRole('button', { name: 'Elegir pedido #15 de Tienda La Esquina' }),
      );

      expect(await screen.findByRole('region', { name: 'Pedido #15' })).toBeInTheDocument();
      expect(buscarSimulado).toHaveBeenCalledWith(15);
      expect(screen.queryByRole('list', { name: 'Pedidos encontrados' })).not.toBeInTheDocument();
      const form = await abrirFormulario(usuario);
      await llenar(usuario, form, '1', 'Mango quebrado');
      await usuario.click(within(form).getByRole('button', { name: 'Registrar devolución' }));

      expect(await screen.findByRole('link', { name: 'Ver devolución #41' })).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledWith(15, {
        pedidoDetalleId: 900,
        cantidad: 1,
        motivo: 'Mango quebrado',
      });
    });

    it('editar el campo después de elegir vuelve a mostrar los resultados', async function () {
      const usuario = userEvent.setup();
      renderizar();
      const zona = await escribir(usuario, 'esquina');
      await usuario.click(
        await screen.findByRole('button', { name: 'Elegir pedido #15 de Tienda La Esquina' }),
      );
      await screen.findByRole('region', { name: 'Pedido #15' });

      await usuario.type(within(zona).getByLabelText('Número de pedido o cliente'), ' sur');

      expect(screen.queryByRole('region', { name: 'Pedido #15' })).not.toBeInTheDocument();
      await waitFor(function () {
        expect(buscarClientesSimulado).toHaveBeenLastCalledWith({
          busqueda: 'esquina sur',
          pagina: 1,
        });
      });
      expect(await screen.findByRole('list', { name: 'Pedidos encontrados' })).toBeInTheDocument();
    });

    it('"Cargar más pedidos" trae la siguiente página conservando la búsqueda', async function () {
      const usuario = userEvent.setup();
      buscarClientesSimulado.mockImplementation(function (filtro) {
        return Promise.resolve(
          filtro.pagina === 2
            ? paginaOpciones([opcion(7)], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 })
            : paginaOpciones([opcion(15)], { total: 2, porPagina: 1, totalPaginas: 2 }),
        );
      });
      renderizar();
      await escribir(usuario, 'esquina');
      await screen.findByRole('list', { name: 'Pedidos encontrados' });

      await usuario.click(screen.getByRole('button', { name: 'Cargar más pedidos' }));

      expect(
        await screen.findByRole('button', { name: 'Elegir pedido #7 de Tienda La Esquina' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Elegir pedido #15 de Tienda La Esquina' }),
      ).toBeInTheDocument();
      expect(
        buscarClientesSimulado.mock.calls.map(function (llamada) {
          return llamada[0];
        }),
      ).toEqual([
        { busqueda: 'esquina', pagina: 1 },
        { busqueda: 'esquina', pagina: 2 },
      ]);
      expect(screen.queryByRole('button', { name: 'Cargar más pedidos' })).not.toBeInTheDocument();
    });
  });
});
