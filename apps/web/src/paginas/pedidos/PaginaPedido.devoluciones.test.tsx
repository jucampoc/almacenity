import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  DetalleDevolucion,
  DetallePedidoEmpleado,
  EstadoPedido,
  PerfilUsuario,
} from '@almacenity/tipos';
import { PERMISOS_ROL_PREDETERMINADO } from '@almacenity/tipos';
import { listarCatalogo, listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import { obtenerPedido, registrarDevolucion } from '../../api/ventas';
import { crearPagina, renderizarComo } from '../../pruebas/catalogo';
import { crearDetalle } from '../../pruebas/pedidos';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { buscarEstado, consultarEstado } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, obtenerPedido: vi.fn(), registrarDevolucion: vi.fn() };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn(), listarCatalogo: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerPedido);
const registrarSimulado = vi.mocked(registrarDevolucion);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([]));
vi.mocked(listarVariantesCarrito).mockResolvedValue([]);

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño de prueba', rolPredeterminado: 'dueno' };
const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rolPredeterminado: 'distribuidor',
};
const DISTRIBUIDOR_CON_PERMISO: UsuarioDePrueba = {
  ...DISTRIBUIDOR,
  permisos: [...PERMISOS_ROL_PREDETERMINADO.distribuidor, 'devoluciones.gestionar'],
};
const ESCOBA = 'Escoba plástica';
const TOALLA = 'Toalla de baño (Azul)';

function crearPedido(estado: EstadoPedido = 'entregado'): DetallePedidoEmpleado {
  const detalle = crearDetalle();
  return {
    id: detalle.id,
    mayorista: false,
    numero: 12,
    estado,
    fecha: detalle.fecha,
    nota: detalle.nota,
    total: detalle.total,
    lineas: detalle.lineas.map(function (linea, indice) {
      return { ...linea, pedidoDetalleId: 900 + indice };
    }),
    version: '2026-10-13T15:00:00.000Z',
    cliente: {
      id: 2,
      nombre: 'Tienda La Esquina',
      telefono: '3000000101',
      direccion: 'Calle 10 # 5-20',
      tieneCuenta: false,
    },
    creadoPor: { id: 4, nombre: 'Distribuidor de prueba' },
    factura: null,
    fechaEntrega: estado === 'entregado' ? '2026-10-15T15:00:00.000Z' : null,
    cancelacion: null,
  };
}

function crearDevolucion(cambios: Partial<DetalleDevolucion> = {}): DetalleDevolucion {
  return {
    id: 40,
    fecha: '2026-11-15T15:00:00.000Z',
    estado: 'pendiente',
    cantidad: 2,
    motivo: 'Tapa rota',
    montoCredito: 0,
    fotos: [],
    pedido: { numero: 12, estado: 'entregado' },
    cliente: { id: 2, nombre: 'Tienda La Esquina' },
    linea: {
      varianteId: 8,
      codigo: 'P-007',
      nombre: 'Toalla de baño',
      variante: 'Azul',
      codigoVariante: null,
      cantidadPedida: 2,
      precioUnitario: 22000,
    },
    resolucion: null,
    ...cambios,
  };
}

async function abrir(usuario: UsuarioDePrueba | PerfilUsuario = ENCARGADA) {
  const enrutador = renderizarComo(usuario, '/pedidos/12');
  await screen.findByRole('heading', { name: 'Pedido #12' });
  return enrutador;
}

function linea(nombre: string) {
  return within(screen.getByRole('region', { name: 'Productos del pedido' })).getByRole(
    'listitem',
    { name: nombre },
  );
}

function formulario(nombre: string) {
  return screen.getByRole('form', { name: `Devolución de ${nombre}` });
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>, nombre: string) {
  await usuario.click(
    within(linea(nombre)).getByRole('button', { name: `Registrar devolución de ${nombre}` }),
  );
  return formulario(nombre);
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

function enviar(form: HTMLElement) {
  return within(form).getByRole('button', { name: 'Registrar devolución' });
}

describe('PaginaPedido: registrar devoluciones', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    registrarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(crearPedido());
    registrarSimulado.mockResolvedValue(crearDevolucion());
  });

  describe('permisos', function () {
    it('con devoluciones.gestionar y pedido entregado ofrece registrar en cada línea', async function () {
      await abrir();

      for (const nombre of [ESCOBA, TOALLA]) {
        expect(
          within(linea(nombre)).getByRole('button', { name: `Registrar devolución de ${nombre}` }),
        ).toBeInTheDocument();
      }
    });

    it.each([
      ['el dueño', DUENO],
      ['el distribuidor', DISTRIBUIDOR],
    ])('%s sin devoluciones.gestionar no ve la acción', async function (_rol, usuario) {
      await abrir(usuario);

      expect(
        screen.queryByRole('button', { name: /^Registrar devolución/ }),
      ).not.toBeInTheDocument();
    });

    it('un permiso concedido al distribuidor muestra la acción', async function () {
      await abrir(DISTRIBUIDOR_CON_PERMISO);

      expect(
        screen.getByRole('button', { name: `Registrar devolución de ${ESCOBA}` }),
      ).toBeInTheDocument();
    });

    it.each(['pendiente', 'facturado', 'empacado', 'en_reparto', 'cancelado'] as const)(
      'en un pedido %s no se ofrece aunque haya permiso',
      async function (estado) {
        obtenerSimulado.mockResolvedValue(crearPedido(estado));
        await abrir();

        expect(
          screen.queryByRole('button', { name: /^Registrar devolución/ }),
        ).not.toBeInTheDocument();
      },
    );
  });

  describe('envío', function () {
    it('envía la línea, la cantidad y el motivo recortado una sola vez', async function () {
      const usuario = userEvent.setup();
      await abrir();
      const form = await abrirFormulario(usuario, TOALLA);
      expect(within(form).getByLabelText('Cantidad a devolver')).toHaveValue('1');
      expect(within(form).getByText('Se vendieron 2')).toBeInTheDocument();

      await llenar(usuario, form, '2', '  Tapa rota  ');
      await usuario.click(enviar(form));

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(registrarSimulado).toHaveBeenCalledWith(12, {
        pedidoDetalleId: 901,
        cantidad: 2,
        motivo: 'Tapa rota',
      });
    });

    it('valida localmente la cantidad contra lo vendido y el motivo, sin enviar', async function () {
      const usuario = userEvent.setup();
      await abrir();
      const form = await abrirFormulario(usuario, TOALLA);

      await llenar(usuario, form, '3', 'ab');
      await usuario.click(enviar(form));

      expect(within(form).getByLabelText('Cantidad a devolver')).toHaveAccessibleDescription(
        'Se vendieron 2 Escribe una cantidad entera entre 1 y 2',
      );
      expect(
        within(form).getByText('Escribe un motivo de entre 3 y 500 caracteres'),
      ).toBeInTheDocument();
      expect(within(form).getByLabelText('Motivo')).toHaveAttribute('aria-invalid', 'true');
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('mientras envía bloquea el botón y no duplica la solicitud', async function () {
      const usuario = userEvent.setup();
      let responder: (detalle: DetalleDevolucion) => void = function () {};
      registrarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      await abrir();
      const form = await abrirFormulario(usuario, ESCOBA);
      await llenar(usuario, form, '1', 'Mango quebrado');

      await usuario.dblClick(enviar(form));
      const enviando = within(form).getByRole('button', { name: 'Registrando…' });
      await usuario.click(enviando);

      expect(enviando).toBeDisabled();
      expect(within(form).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);

      responder(crearDevolucion());
      expect(await screen.findByRole('link', { name: 'Ver devolución #40' })).toBeInTheDocument();
    });
  });

  describe('éxito', function () {
    it('confirma, cierra el formulario y enlaza al detalle creado', async function () {
      const usuario = userEvent.setup();
      await abrir();
      const form = await abrirFormulario(usuario, TOALLA);
      await llenar(usuario, form, '2', 'Tapa rota');

      await usuario.click(enviar(form));

      const confirmacion = await buscarEstado(linea(TOALLA));
      expect(confirmacion).toHaveTextContent('Devolución #40 registrada como pendiente.');
      expect(
        within(confirmacion).getByRole('link', { name: 'Ver devolución #40' }),
      ).toHaveAttribute('href', '/devoluciones/40');
      expect(
        screen.queryByRole('form', { name: `Devolución de ${TOALLA}` }),
      ).not.toBeInTheDocument();
      expect(consultarEstado(linea(ESCOBA))).not.toBeInTheDocument();
    });
  });

  describe('errores', function () {
    it('un 409 de cantidad se muestra junto al formulario, conserva lo escrito y permite corregir', async function () {
      const usuario = userEvent.setup();
      registrarSimulado
        .mockRejectedValueOnce(
          new ErrorApi(409, ['Solo se puede devolver 1 unidad más de esta línea (se vendieron 2)']),
        )
        .mockResolvedValueOnce(crearDevolucion({ id: 41, cantidad: 1 }));
      await abrir();
      const form = await abrirFormulario(usuario, TOALLA);
      await llenar(usuario, form, '2', 'Tapa rota');

      await usuario.click(enviar(form));

      expect(await within(form).findByRole('alert')).toHaveTextContent(
        'Solo se puede devolver 1 unidad más de esta línea (se vendieron 2)',
      );
      expect(within(form).getByLabelText('Cantidad a devolver')).toHaveValue('2');
      expect(within(form).getByLabelText('Motivo')).toHaveValue('Tapa rota');
      expect(enviar(form)).toBeEnabled();

      await llenar(usuario, form, '1', 'Tapa rota');
      await usuario.click(enviar(form));

      expect(await screen.findByRole('link', { name: 'Ver devolución #41' })).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(2);
      expect(registrarSimulado).toHaveBeenLastCalledWith(12, {
        pedidoDetalleId: 901,
        cantidad: 1,
        motivo: 'Tapa rota',
      });
    });

    it('un 400 se muestra en el formulario de la línea', async function () {
      const usuario = userEvent.setup();
      registrarSimulado.mockRejectedValueOnce(
        new ErrorApi(400, ['La línea indicada no pertenece a este pedido']),
      );
      await abrir();
      const form = await abrirFormulario(usuario, ESCOBA);
      await llenar(usuario, form, '1', 'Mango quebrado');

      await usuario.click(enviar(form));

      expect(await within(form).findByRole('alert')).toHaveTextContent(
        'La línea indicada no pertenece a este pedido',
      );
      expect(screen.queryByRole('link', { name: /^Ver devolución/ })).not.toBeInTheDocument();
    });
  });
});
