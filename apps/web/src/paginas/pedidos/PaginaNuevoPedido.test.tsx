import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ClienteResumen, PedidoConCliente } from '@almacenity/tipos';
import { listarCatalogo, obtenerProductoCatalogo } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  clavesVentas,
  crearCliente,
  crearPedidoPorCliente,
  listarClientes,
  listarPedidosEmpleado,
} from '../../api/ventas';
import {
  DETALLE_TOALLA,
  ESCOBA_CATALOGO,
  TOALLA_CATALOGO,
  crearLineaCarrito,
  crearPagina,
  renderizarComo,
} from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarClientes: vi.fn(),
    crearCliente: vi.fn(),
    crearPedidoPorCliente: vi.fn(),
    listarPedidosEmpleado: vi.fn(),
  };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarCatalogo: vi.fn(), obtenerProductoCatalogo: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarClientesSimulado = vi.mocked(listarClientes);
const crearClienteSimulado = vi.mocked(crearCliente);
const crearPedidoSimulado = vi.mocked(crearPedidoPorCliente);
const listarCatalogoSimulado = vi.mocked(listarCatalogo);
vi.mocked(obtenerProductoCatalogo).mockResolvedValue(DETALLE_TOALLA);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(listarPedidosEmpleado).mockResolvedValue({
  pedidos: [],
  total: 0,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 0,
});

const RUTA = '/pedidos/nuevo';
const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 4,
  nombre: 'Distribuidor Uno',
  rolPredeterminado: 'distribuidor',
};
const CLAVE_BORRADOR = 'almacenity.borrador.pedido.4';
const ESQUINA: ClienteResumen = {
  id: 2,
  nombre: 'Tienda La Esquina',
  telefono: '3000000101',
  direccion: 'Calle 10 # 5-20',
  tieneCuenta: false,
};
const CON_CUENTA: ClienteResumen = {
  id: 1,
  nombre: 'Cliente de prueba',
  telefono: '3000000004',
  direccion: 'Calle 1 # 1-01',
  tieneCuenta: true,
};
const PEDIDO: PedidoConCliente = {
  id: 12,
  numero: 12,
  estado: 'pendiente',
  fecha: '2026-10-13T15:00:00.000Z',
  nota: null,
  total: 29700,
  lineas: [
    {
      varianteId: 1,
      codigo: 'P-001',
      nombre: 'Escoba plástica',
      variante: null,
      cantidad: 3,
      precioUnitario: 9900,
      subtotal: 29700,
    },
  ],
  cliente: ESQUINA,
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function conflicto(message: string, lineas: unknown[]): ErrorApi {
  return new ErrorApi(409, [message], { statusCode: 409, message, error: 'Conflict', lineas });
}

async function elegirEsquina(usuario: UserEvent) {
  await usuario.type(screen.getByLabelText('Buscar cliente'), 'tienda');
  await usuario.click(await screen.findByRole('button', { name: 'Elegir Tienda La Esquina' }));
  await screen.findByRole('group', { name: 'Cliente elegido' });
}

async function agregarEscoba(usuario: UserEvent) {
  const campo = screen.getByLabelText('Buscar producto');
  await usuario.clear(campo);
  await usuario.type(campo, 'escoba');
  await usuario.click(await screen.findByRole('button', { name: 'Agregar Escoba plástica' }));
}

async function agregarToallaAzul(usuario: UserEvent) {
  const campo = screen.getByLabelText('Buscar producto');
  await usuario.clear(campo);
  await usuario.type(campo, 'toalla');
  await usuario.click(await screen.findByRole('button', { name: 'Agregar Toalla de baño' }));
  await usuario.click(await screen.findByRole('button', { name: /^Azul/ }));
}

function lineasDelPedido() {
  return screen.getByRole('list', { name: 'Productos del pedido' });
}

function cantidad(nombre: string) {
  return screen.getByLabelText(`Cantidad de ${nombre}`);
}

describe('PaginaNuevoPedido', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    listarClientesSimulado.mockReset();
    crearClienteSimulado.mockReset();
    crearPedidoSimulado.mockReset();
    listarCatalogoSimulado.mockReset();
    listarClientesSimulado.mockResolvedValue({
      clientes: [ESQUINA, CON_CUENTA],
      total: 2,
      pagina: 1,
      porPagina: 10,
      totalPaginas: 1,
    });
    listarCatalogoSimulado.mockResolvedValue(crearPagina([ESCOBA_CATALOGO, TOALLA_CATALOGO]));
  });

  describe('cliente', function () {
    it('busca tras la espera, elige un cliente y permite cambiarlo', async function () {
      const usuario = userEvent.setup();
      renderizarComo(DISTRIBUIDOR, RUTA);

      expect(await screen.findByRole('heading', { name: 'Nuevo pedido' })).toBeInTheDocument();
      expect(document.title).toBe('Nuevo pedido · Almacenity');
      await usuario.type(screen.getByLabelText('Buscar cliente'), 'tien');
      expect(listarClientesSimulado).not.toHaveBeenCalled();

      await waitFor(function () {
        expect(listarClientesSimulado).toHaveBeenCalledWith({ busqueda: 'tien', porPagina: 10 });
      });
      expect(listarClientesSimulado).toHaveBeenCalledTimes(1);
      const esquina = await screen.findByRole('button', { name: 'Elegir Tienda La Esquina' });
      expect(normalizar(esquina.textContent)).toContain('3000000101');
      expect(normalizar(esquina.textContent)).toContain('Calle 10 # 5-20');
      expect(esquina).not.toHaveTextContent('Tiene cuenta');
      expect(screen.getByRole('button', { name: 'Elegir Cliente de prueba' })).toHaveTextContent(
        'Tiene cuenta',
      );

      await usuario.click(esquina);

      const elegido = screen.getByRole('group', { name: 'Cliente elegido' });
      expect(elegido).toHaveTextContent('Tienda La Esquina');
      expect(screen.queryByLabelText('Buscar cliente')).not.toBeInTheDocument();

      await usuario.click(within(elegido).getByRole('button', { name: 'Cambiar' }));

      expect(screen.getByLabelText('Buscar cliente')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Cliente elegido' })).not.toBeInTheDocument();
    });

    it('registra un cliente nuevo y queda elegido', async function () {
      const usuario = userEvent.setup();
      const nuevo = { ...ESQUINA, id: 40, nombre: 'Granero San José', telefono: '3105550101' };
      crearClienteSimulado.mockResolvedValue(nuevo);
      renderizarComo(DISTRIBUIDOR, RUTA);

      await usuario.click(await screen.findByRole('button', { name: 'Registrar cliente nuevo' }));
      const formulario = screen.getByRole('form', { name: 'Registrar cliente nuevo' });
      await usuario.type(within(formulario).getByLabelText('Nombre'), 'Granero San José');
      await usuario.type(within(formulario).getByLabelText('Teléfono'), '310 555 0101');
      await usuario.type(within(formulario).getByLabelText('Dirección'), 'Calle 20 # 4-15');
      await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cliente' }));

      expect(crearClienteSimulado).toHaveBeenCalledWith({
        nombre: 'Granero San José',
        telefono: '310 555 0101',
        direccion: 'Calle 20 # 4-15',
      });
      expect(await screen.findByRole('group', { name: 'Cliente elegido' })).toHaveTextContent(
        'Granero San José',
      );
    });

    it('con teléfono repetido ofrece el cliente existente y "Usar este cliente" lo elige', async function () {
      const usuario = userEvent.setup();
      crearClienteSimulado.mockRejectedValue(
        new ErrorApi(409, ['Ya existe un cliente con ese teléfono'], {
          statusCode: 409,
          message: 'Ya existe un cliente con ese teléfono',
          error: 'Conflict',
          cliente: ESQUINA,
        }),
      );
      renderizarComo(DISTRIBUIDOR, RUTA);

      await usuario.click(await screen.findByRole('button', { name: 'Registrar cliente nuevo' }));
      const formulario = screen.getByRole('form', { name: 'Registrar cliente nuevo' });
      await usuario.type(within(formulario).getByLabelText('Nombre'), 'Otra');
      await usuario.type(within(formulario).getByLabelText('Teléfono'), '3000000101');
      await usuario.type(within(formulario).getByLabelText('Dirección'), 'Calle');
      await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cliente' }));

      const aviso = await screen.findByRole('alert');
      expect(aviso).toHaveTextContent('Ya existe un cliente con ese teléfono');
      expect(aviso).toHaveTextContent('Tienda La Esquina');
      await usuario.click(within(aviso).getByRole('button', { name: 'Usar este cliente' }));

      expect(screen.getByRole('group', { name: 'Cliente elegido' })).toHaveTextContent(
        'Tienda La Esquina',
      );
    });
  });

  describe('productos', function () {
    it('el buscador está deshabilitado sin cliente', async function () {
      renderizarComo(DISTRIBUIDOR, RUTA);

      expect(await screen.findByLabelText('Buscar producto')).toBeDisabled();
      expect(screen.getByText('Elige primero un cliente.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Crear pedido' })).toBeDisabled();
    });

    it('agrega productos sin variantes y con variante, y calcula el total', async function () {
      const usuario = userEvent.setup();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);

      await agregarEscoba(usuario);
      expect(listarCatalogoSimulado).toHaveBeenCalledWith({
        busqueda: 'escoba',
        soloDisponibles: true,
        porPagina: 10,
      });
      await agregarToallaAzul(usuario);

      const lineas = within(lineasDelPedido()).getAllByRole('listitem');
      expect(
        lineas.map(function (linea) {
          return linea.getAttribute('aria-label');
        }),
      ).toEqual(['Escoba plástica', 'Toalla de baño (Azul)']);
      expect(normalizar(lineas[1].textContent)).toContain('TOA-AZ');
      expect(normalizar(lineas[1].textContent)).toContain(normalizar(formatearPesos(22000)));
      expect(normalizar(lineasDelPedido().parentElement?.textContent ?? '')).toContain(
        `Total ${normalizar(formatearPesos(31900))}`,
      );
    });

    it('no duplica una línea: enfoca la existente y avisa', async function () {
      const usuario = userEvent.setup();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);
      await agregarEscoba(usuario);

      await agregarEscoba(usuario);

      expect(within(lineasDelPedido()).getAllByRole('listitem')).toHaveLength(1);
      expect(screen.getByText('Escoba plástica ya está en el pedido')).toBeInTheDocument();
      expect(cantidad('Escoba plástica')).toHaveFocus();
    });

    it('la cantidad no supera el disponible, quitar elimina la línea y el total se actualiza', async function () {
      const usuario = userEvent.setup();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);
      await agregarToallaAzul(usuario);
      const sumar = screen.getByRole('button', {
        name: 'Sumar uno a cantidad de toalla de baño (azul)',
      });

      await usuario.click(sumar);

      expect(cantidad('Toalla de baño (Azul)')).toHaveValue('2');
      expect(sumar).toBeDisabled();
      expect(normalizar(lineasDelPedido().parentElement?.textContent ?? '')).toContain(
        `Total ${normalizar(formatearPesos(44000))}`,
      );

      await usuario.click(screen.getByRole('button', { name: 'Quitar Toalla de baño (Azul)' }));

      expect(screen.queryByRole('list', { name: 'Productos del pedido' })).not.toBeInTheDocument();
    });
  });

  describe('confirmar', function () {
    async function prepararEscobaPorTres(usuario: UserEvent) {
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);
      await agregarEscoba(usuario);
      const sumar = screen.getByRole('button', { name: 'Sumar uno a cantidad de escoba plástica' });
      await usuario.click(sumar);
      await usuario.click(sumar);
    }

    it('envía cliente, líneas con precioEsperado, nota y clave', async function () {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockResolvedValue(PEDIDO);
      await prepararEscobaPorTres(usuario);
      await usuario.type(
        screen.getByLabelText('Indicaciones para la bodega (opcional)'),
        ' Entregar el lunes ',
      );
      expect(screen.getByText('19/500')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(crearPedidoSimulado).toHaveBeenCalledWith({
        clienteId: 2,
        lineas: [{ varianteId: 1, cantidad: 3, precioEsperado: 9900 }],
        nota: 'Entregar el lunes',
        claveIdempotencia: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      });
    });

    it('muestra "Creando…" mientras envía', async function () {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockReturnValue(new Promise(function () {}));
      await prepararEscobaPorTres(usuario);

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(screen.getByRole('button', { name: 'Creando…' })).toBeDisabled();
    });

    it('409 de stock recorta la cantidad, actualiza el disponible y avisa', async function () {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockRejectedValueOnce(
        conflicto('Algunos productos no tienen stock suficiente', [
          {
            varianteId: 8,
            nombre: 'Toalla de baño (Azul)',
            solicitado: 2,
            disponible: 1,
            motivo: 'stock',
          },
        ]),
      );
      crearPedidoSimulado.mockResolvedValueOnce(PEDIDO);
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);
      await agregarToallaAzul(usuario);
      await usuario.click(
        screen.getByRole('button', { name: 'Sumar uno a cantidad de toalla de baño (azul)' }),
      );

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      const aviso = await screen.findByRole('alert');
      expect(aviso).toHaveTextContent('Algunos productos no tienen stock suficiente');
      expect(aviso).toHaveTextContent('Toalla de baño (Azul): pediste 2, hay 1');
      expect(cantidad('Toalla de baño (Azul)')).toHaveValue('1');
      expect(screen.getByRole('listitem', { name: 'Toalla de baño (Azul)' })).toHaveTextContent(
        'Disponible: 1',
      );

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(crearPedidoSimulado.mock.calls[1][0].lineas).toEqual([
        { varianteId: 8, cantidad: 1, precioEsperado: 22000 },
      ]);
      expect(crearPedidoSimulado.mock.calls[1][0].claveIdempotencia).not.toBe(
        crearPedidoSimulado.mock.calls[0][0].claveIdempotencia,
      );
    });

    it('409 de precio actualiza el precio, muestra anterior y nuevo y permite reconfirmar', async function () {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockRejectedValueOnce(
        conflicto('El precio de algunos productos cambió', [
          {
            varianteId: 1,
            nombre: 'Escoba plástica',
            precioEsperado: 9900,
            precioActual: 10500,
          },
        ]),
      );
      crearPedidoSimulado.mockResolvedValueOnce(PEDIDO);
      await prepararEscobaPorTres(usuario);

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      const aviso = await screen.findByRole('alert');
      expect(normalizar(aviso.textContent)).toContain(
        normalizar(
          `Escoba plástica: antes ${formatearPesos(9900)}, ahora ${formatearPesos(10500)}`,
        ),
      );
      expect(normalizar(lineasDelPedido().parentElement?.textContent ?? '')).toContain(
        `Total ${normalizar(formatearPesos(31500))}`,
      );

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(crearPedidoSimulado.mock.calls[1][0].lineas).toEqual([
        { varianteId: 1, cantidad: 3, precioEsperado: 10500 },
      ]);
      expect(
        await screen.findByRole('heading', { name: 'Pedido #12 creado para Tienda La Esquina' }),
      ).toBeInTheDocument();
    });

    it('un error de red conserva todo y el reintento usa la misma clave', async function () {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      crearPedidoSimulado.mockResolvedValueOnce(PEDIDO);
      await prepararEscobaPorTres(usuario);
      await usuario.type(
        screen.getByLabelText('Indicaciones para la bodega (opcional)'),
        'Urgente',
      );

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(await screen.findByText('No se pudo conectar con el servidor')).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Cliente elegido' })).toHaveTextContent(
        'Tienda La Esquina',
      );
      expect(cantidad('Escoba plástica')).toHaveValue('3');
      expect(screen.getByLabelText('Indicaciones para la bodega (opcional)')).toHaveValue(
        'Urgente',
      );

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      await screen.findByRole('heading', { name: 'Pedido #12 creado para Tienda La Esquina' });
      expect(crearPedidoSimulado.mock.calls[1][0].claveIdempotencia).toBe(
        crearPedidoSimulado.mock.calls[0][0].claveIdempotencia,
      );
    });

    it.each([
      ['un cliente inactivo', new ErrorApi(400, ['El cliente no existe o está inactivo'])],
      [
        'el límite de pedidos',
        new ErrorApi(429, ['Demasiados intentos. Intenta de nuevo en 60 segundos.']),
      ],
    ])('%s se muestra sin perder lo escrito', async function (_caso, error) {
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockRejectedValue(error);
      await prepararEscobaPorTres(usuario);

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(error.mensajes[0]);
      expect(cantidad('Escoba plástica')).toHaveValue('3');
    });

    it('con éxito muestra el resumen, borra borrador y clave, invalida ventas y "Crear otro pedido" limpia', async function () {
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const usuario = userEvent.setup();
      crearPedidoSimulado.mockResolvedValue(PEDIDO);
      await prepararEscobaPorTres(usuario);
      expect(localStorage.getItem(CLAVE_BORRADOR)).not.toBeNull();

      await usuario.click(screen.getByRole('button', { name: 'Crear pedido' }));

      expect(
        await screen.findByRole('heading', { name: 'Pedido #12 creado para Tienda La Esquina' }),
      ).toBeInTheDocument();
      const detalle = screen.getByRole('region', { name: 'Detalle del pedido creado' });
      expect(normalizar(detalle.textContent)).toContain(`3 × ${normalizar(formatearPesos(9900))}`);
      expect(normalizar(detalle.textContent)).toContain(normalizar(formatearPesos(29700)));
      expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();
      expect(sessionStorage.getItem('almacenity.pedido-empleado.clave.4')).toBeNull();
      expect(invalidar).toHaveBeenCalledWith({ queryKey: clavesVentas.todas });
      expect(screen.getByRole('link', { name: 'Volver a pedidos' })).toHaveAttribute(
        'href',
        '/pedidos',
      );
      expect(screen.getByRole('link', { name: 'Ver pedido' })).toHaveAttribute(
        'href',
        '/pedidos/12',
      );
      invalidar.mockRestore();

      await usuario.click(screen.getByRole('button', { name: 'Crear otro pedido' }));

      expect(screen.getByLabelText('Buscar cliente')).toHaveValue('');
      expect(screen.queryByRole('list', { name: 'Productos del pedido' })).not.toBeInTheDocument();
      expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();
    });
  });

  describe('borrador', function () {
    function guardarBorradorDe(clave: string) {
      localStorage.setItem(
        clave,
        JSON.stringify({
          cliente: ESQUINA,
          lineas: [crearLineaCarrito({ cantidad: 4 })],
          nota: 'Dejar en portería',
        }),
      );
    }

    it('se guarda en localStorage al editar', async function () {
      const usuario = userEvent.setup();
      renderizarComo(DISTRIBUIDOR, RUTA);
      await elegirEsquina(usuario);

      await waitFor(function () {
        expect(JSON.parse(localStorage.getItem(CLAVE_BORRADOR) as string)).toMatchObject({
          cliente: ESQUINA,
          lineas: [],
          nota: '',
        });
      });
    });

    it('restaura cliente, líneas y nota del mismo usuario', async function () {
      guardarBorradorDe(CLAVE_BORRADOR);
      renderizarComo(DISTRIBUIDOR, RUTA);

      expect(await screen.findByRole('group', { name: 'Cliente elegido' })).toHaveTextContent(
        'Tienda La Esquina',
      );
      expect(cantidad('Escoba plástica')).toHaveValue('4');
      expect(screen.getByLabelText('Indicaciones para la bodega (opcional)')).toHaveValue(
        'Dejar en portería',
      );
    });

    it('es por usuario: otro empleado no ve el borrador ajeno', async function () {
      guardarBorradorDe(CLAVE_BORRADOR);
      renderizarComo(
        { id: 7, nombre: 'Distribuidor Dos', rolPredeterminado: 'distribuidor' },
        RUTA,
      );

      expect(await screen.findByLabelText('Buscar cliente')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Productos del pedido' })).not.toBeInTheDocument();
      expect(localStorage.getItem(CLAVE_BORRADOR)).not.toBeNull();
    });

    it('"Descartar pedido" pide confirmación dentro de la página y borra el borrador', async function () {
      const usuario = userEvent.setup();
      guardarBorradorDe(CLAVE_BORRADOR);
      sessionStorage.setItem('almacenity.pedido-empleado.clave.4', '{"clave":"x","firma":"y"}');
      renderizarComo(DISTRIBUIDOR, RUTA);
      await screen.findByRole('group', { name: 'Cliente elegido' });

      await usuario.click(screen.getByRole('button', { name: 'Descartar pedido' }));
      const dialogo = screen.getByRole('alertdialog');
      await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      expect(screen.getByRole('group', { name: 'Cliente elegido' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Descartar pedido' }));
      await usuario.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar descarte' }),
      );

      expect(screen.getByLabelText('Buscar cliente')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Productos del pedido' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Indicaciones para la bodega (opcional)')).toHaveValue('');
      expect(localStorage.getItem(CLAVE_BORRADOR)).toBeNull();
      expect(sessionStorage.getItem('almacenity.pedido-empleado.clave.4')).toBeNull();
    });
  });

  describe('acceso', function () {
    it.each([
      ['distribuidor', DISTRIBUIDOR],
      ['encargada', { id: 2, nombre: 'Encargada Uno', rolPredeterminado: 'encargada' as const }],
    ])('%s ve la sección Pedidos y llega al nuevo pedido', async function (_rol, sesion) {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(sesion, '/pedidos');

      expect(await screen.findByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
      expect(await screen.findByText('Aún no hay pedidos')).toBeInTheDocument();
      expect(document.title).toBe('Pedidos · Almacenity');

      await usuario.click(screen.getByRole('link', { name: 'Nuevo pedido' }));

      expect(enrutador.state.location.pathname).toBe(RUTA);
      expect(await screen.findByRole('heading', { name: 'Nuevo pedido' })).toBeInTheDocument();
    });

    it.each([
      ['cliente', { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' as const }],
      ['empacador', { id: 3, nombre: 'Empacador Uno', rolPredeterminado: 'empacador' as const }],
      ['dueño', { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' as const }],
    ])('%s no puede entrar', async function (_rol, sesion) {
      const enrutador = renderizarComo(sesion, RUTA);

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
    });
  });
});
