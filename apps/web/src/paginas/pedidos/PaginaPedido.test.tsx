import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  DetalleFacturaInterna,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PerfilUsuario,
} from '@almacenity/tipos';
import { listarCatalogo, listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  cancelarPedido,
  editarPedido,
  facturarPedido,
  listarPedidosEmpleado,
  obtenerFactura,
  obtenerPedido,
} from '../../api/ventas';
import { crearPerfil, type UsuarioDePrueba } from '../../pruebas/sesion';
import { crearPagina, renderizarComo } from '../../pruebas/catalogo';
import { crearDetalle } from '../../pruebas/pedidos';
import { formatearFechaHora } from '../../utilidades/fechas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    obtenerPedido: vi.fn(),
    editarPedido: vi.fn(),
    cancelarPedido: vi.fn(),
    facturarPedido: vi.fn(),
    obtenerFactura: vi.fn(),
    listarPedidosEmpleado: vi.fn(),
  };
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
const editarSimulado = vi.mocked(editarPedido);
const cancelarSimulado = vi.mocked(cancelarPedido);
const facturarSimulado = vi.mocked(facturarPedido);
const obtenerFacturaSimulado = vi.mocked(obtenerFactura);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });
vi.mocked(listarCatalogo).mockResolvedValue(crearPagina([]));
vi.mocked(listarPedidosEmpleado).mockResolvedValue({
  pedidos: [],
  total: 0,
  pagina: 1,
  porPagina: 20,
  totalPaginas: 0,
});

const DISTRIBUIDOR: UsuarioDePrueba = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rolPredeterminado: 'distribuidor',
};
const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const VERSION = '2026-10-13T15:00:00.000Z';

function crearPedidoEmpleado(cambios: Partial<DetallePedidoEmpleado> = {}): DetallePedidoEmpleado {
  const detalle = crearDetalle();
  return {
    id: detalle.id,
    mayorista: false,
    numero: 12,
    estado: 'pendiente',
    fecha: detalle.fecha,
    nota: detalle.nota,
    total: detalle.total,
    lineas: detalle.lineas.map(function (linea, indice) {
      return { ...linea, pedidoDetalleId: 900 + indice };
    }),
    version: VERSION,
    cliente: {
      id: 2,
      nombre: 'Tienda La Esquina',
      telefono: '3000000101',
      direccion: 'Calle 10 # 5-20',
      tieneCuenta: false,
    },
    creadoPor: { id: 4, nombre: 'Distribuidor de prueba' },
    factura: null,
    fechaEntrega: null,
    cancelacion: null,
    ...cambios,
  };
}

async function abrir(usuario: UsuarioDePrueba | PerfilUsuario = DISTRIBUIDOR) {
  renderizarComo(usuario, '/pedidos/12');
  return screen.findByRole('heading', { name: 'Pedido #12' });
}

describe('PaginaPedido', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    editarSimulado.mockReset();
    cancelarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    vi.mocked(listarVariantesCarrito).mockResolvedValue([]);
  });

  it('muestra número, estado con los nombres internos, cliente, creador, líneas, nota y total', async function () {
    await abrir();

    expect(obtenerSimulado).toHaveBeenCalledWith(12);
    expect(document.title).toBe('Pedido #12 · Almacenity');
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    const cliente = screen.getByRole('region', { name: 'Cliente' });
    expect(cliente).toHaveTextContent('Tienda La Esquina');
    expect(cliente).toHaveTextContent('3000000101');
    expect(cliente).toHaveTextContent('Calle 10 # 5-20');
    expect(screen.getByText('Creado por Distribuidor de prueba')).toBeInTheDocument();
    const productos = screen.getByRole('region', { name: 'Productos del pedido' });
    expect(
      within(productos).getByRole('listitem', { name: 'Toalla de baño (Azul)' }),
    ).toBeInTheDocument();
    expect(productos).toHaveTextContent('Entregar en la tarde');
    expect(screen.getByRole('button', { name: 'Editar pedido' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a pedidos' })).toHaveAttribute(
      'href',
      '/pedidos',
    );
  });

  it('un pedido cancelado muestra motivo, fecha y quién lo canceló, sin botones', async function () {
    obtenerSimulado.mockResolvedValue(
      crearPedidoEmpleado({
        estado: 'cancelado',
        cancelacion: {
          motivo: 'Cliente desistió',
          fecha: '2026-10-13T18:30:00.000Z',
          canceladoPor: { id: 2, nombre: 'Encargada de prueba' },
        },
      }),
    );
    await abrir();

    const cancelacion = screen.getByRole('region', { name: 'Cancelación' });
    expect(cancelacion).toHaveTextContent(
      `Por Encargada de prueba el ${formatearFechaHora('2026-10-13T18:30:00.000Z')}`,
    );
    expect(cancelacion).toHaveTextContent('Motivo: Cliente desistió');
    expect(screen.getByText('Cancelado')).toBeInTheDocument();
    expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  });

  it('el motivo de cancelación es obligatorio y el error aparece junto al campo', async function () {
    const usuario = userEvent.setup();
    cancelarSimulado.mockResolvedValue(
      crearPedidoEmpleado({
        estado: 'cancelado',
        version: '2026-10-13T19:00:00.000Z',
        cancelacion: {
          motivo: 'Sin respuesta del cliente',
          fecha: '2026-10-13T19:00:00.000Z',
          canceladoPor: { id: 2, nombre: 'Encargada de prueba' },
        },
      }),
    );
    await abrir(ENCARGADA);

    await usuario.click(screen.getByRole('button', { name: 'Cancelar pedido' }));
    const dialogo = screen.getByRole('alertdialog');
    expect(within(dialogo).getByText('Obligatorio · 0/300')).toBeInTheDocument();
    await usuario.type(within(dialogo).getByLabelText('¿Por qué lo cancelas?'), ' no ');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar cancelación' }));

    const campo = within(dialogo).getByLabelText('¿Por qué lo cancelas?');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription(/El motivo debe tener entre 3 y 300 caracteres/);
    expect(cancelarSimulado).not.toHaveBeenCalled();

    await usuario.clear(campo);
    await usuario.type(campo, 'Sin respuesta del cliente');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Confirmar cancelación' }));

    expect(cancelarSimulado).toHaveBeenCalledWith(12, {
      motivo: 'Sin respuesta del cliente',
      versionEsperada: VERSION,
    });
    expect(await screen.findByText('Pedido cancelado')).toBeInTheDocument();
  });

  it('edita con la ruta de empleados y la versión del pedido', async function () {
    const usuario = userEvent.setup();
    editarSimulado.mockResolvedValue(crearPedidoEmpleado({ version: '2026-10-13T16:00:00.000Z' }));
    await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Editar pedido' }));
    const formulario = await screen.findByRole('form', { name: 'Editar pedido' });
    await usuario.click(
      within(formulario).getByRole('button', { name: 'Quitar Toalla de baño (Azul)' }),
    );
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar cambios' }));

    expect(editarSimulado).toHaveBeenCalledWith(12, {
      lineas: [{ varianteId: 1, cantidad: 3, precioEsperado: 9900 }],
      nota: 'Entregar en la tarde',
      versionEsperada: VERSION,
    });
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
  });

  it.each([
    [403, 'Este pedido lo creó otro distribuidor.'],
    [404, 'No encontramos este pedido'],
  ])('un %i muestra "%s"', async function (estado, mensaje) {
    obtenerSimulado.mockRejectedValue(new ErrorApi(estado, ['x']));
    renderizarComo(DISTRIBUIDOR, '/pedidos/12');

    expect(await screen.findByRole('heading', { name: mensaje })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a pedidos' })).toHaveAttribute('href', '/pedidos');
  });
});

describe('PaginaPedido: emisión de factura', function () {
  const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño de prueba', rolPredeterminado: 'dueno' };
  const FACTURA = { numero: 8 } as FacturaEmpleado;

  function formulario() {
    return screen.getByRole('form', { name: 'Emitir factura' });
  }

  async function abrirFormulario(usuario: UsuarioDePrueba | PerfilUsuario = ENCARGADA) {
    const interaccion = userEvent.setup();
    await abrir(usuario);
    await interaccion.click(screen.getByRole('button', { name: 'Facturar pedido' }));
    return interaccion;
  }

  beforeEach(function () {
    obtenerSimulado.mockReset();
    facturarSimulado.mockReset();
    obtenerFacturaSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    obtenerFacturaSimulado.mockResolvedValue({
      numero: 8,
      fecha: '2026-11-10T15:00:00.000Z',
      formaPago: 'contado',
      plazoDias: null,
      fechaVencimiento: null,
      total: 41800,
      saldo: 41800,
      estado: 'pendiente',
      cliente: { id: 2, nombre: 'Tienda La Esquina' },
      pedido: { numero: 12, estado: 'facturado' },
      planCuotas: null,
      lineas: [],
      pagos: [],
    } as DetalleFacturaInterna);
  });

  describe('visibilidad', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', DUENO],
    ])('%s ve Facturar pedido en un pedido pendiente', async function (_caso, usuario) {
      await abrir(usuario);

      expect(screen.getByRole('button', { name: 'Facturar pedido' })).toBeInTheDocument();
    });

    it('sin facturas.emitir no aparece', async function () {
      await abrir(DISTRIBUIDOR);

      expect(screen.queryByRole('button', { name: 'Facturar pedido' })).not.toBeInTheDocument();
    });

    it('una encargada sin facturas.emitir no lo ve', async function () {
      const perfil = crearPerfil(ENCARGADA);
      await abrir({
        ...perfil,
        permisos: perfil.permisos.filter(function (permiso) {
          return permiso !== 'facturas.emitir';
        }),
      });

      expect(screen.queryByRole('button', { name: 'Facturar pedido' })).not.toBeInTheDocument();
    });

    it('un pedido que no está pendiente no ofrece facturar', async function () {
      obtenerSimulado.mockResolvedValue(crearPedidoEmpleado({ estado: 'facturado' }));

      await abrir(ENCARGADA);

      expect(screen.queryByRole('button', { name: 'Facturar pedido' })).not.toBeInTheDocument();
    });
  });

  describe('opciones de pago', function () {
    it('Contado viene elegido y no pide plazo', async function () {
      await abrirFormulario();

      expect(within(formulario()).getByRole('radio', { name: 'Contado' })).toBeChecked();
      expect(within(formulario()).getByRole('radio', { name: 'Financiado' })).not.toBeChecked();
      expect(within(formulario()).queryByLabelText('Plazo en días')).not.toBeInTheDocument();
    });

    describe('financiado con plan de cuotas', function () {
      beforeEach(function () {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-21T03:00:00.000Z'));
      });

      afterEach(function () {
        vi.useRealTimers();
      });

      function campo(etiqueta: string) {
        return within(formulario()).getByLabelText(etiqueta);
      }

      async function completarPlan(
        interaccion: ReturnType<typeof userEvent.setup>,
        datos: { periodicidad?: 'Quincenal' | 'Mensual'; cuotas?: string; fecha?: string },
      ) {
        await interaccion.click(within(formulario()).getByRole('radio', { name: 'Financiado' }));
        if (datos.periodicidad) {
          await interaccion.click(
            within(formulario()).getByRole('radio', { name: datos.periodicidad }),
          );
        }
        if (datos.cuotas) {
          await interaccion.type(campo('Número de cuotas'), datos.cuotas);
        }
        if (datos.fecha !== undefined) {
          await interaccion.clear(campo('Vencimiento de la primera cuota'));
          if (datos.fecha) {
            await interaccion.type(campo('Vencimiento de la primera cuota'), datos.fecha);
          }
        }
      }

      async function emitir(interaccion: ReturnType<typeof userEvent.setup>) {
        await interaccion.click(
          within(formulario()).getByRole('button', { name: 'Emitir factura' }),
        );
      }

      it('pide periodicidad, cuotas y la primera fecha con hoy en Bogotá, sin plazo en días; Contado lo oculta', async function () {
        const interaccion = await abrirFormulario();

        await interaccion.click(within(formulario()).getByRole('radio', { name: 'Financiado' }));

        expect(
          within(formulario()).getByRole('group', { name: 'Periodicidad' }),
        ).toBeInTheDocument();
        expect(within(formulario()).getByRole('radio', { name: 'Quincenal' })).not.toBeChecked();
        expect(within(formulario()).getByRole('radio', { name: 'Mensual' })).not.toBeChecked();
        expect(campo('Número de cuotas')).toHaveValue('');
        expect(campo('Vencimiento de la primera cuota')).toHaveValue('2026-11-20');
        expect(campo('Vencimiento de la primera cuota')).toHaveAttribute('min', '2026-11-20');
        expect(within(formulario()).queryByLabelText('Plazo en días')).not.toBeInTheDocument();

        await interaccion.click(within(formulario()).getByRole('radio', { name: 'Contado' }));

        expect(within(formulario()).queryByLabelText('Número de cuotas')).not.toBeInTheDocument();
        expect(
          within(formulario()).queryByRole('group', { name: 'Periodicidad' }),
        ).not.toBeInTheDocument();
      });

      it('envía el plan con los tres valores, sin plazo en días', async function () {
        facturarSimulado.mockResolvedValue(FACTURA);
        const interaccion = await abrirFormulario();
        await completarPlan(interaccion, {
          periodicidad: 'Quincenal',
          cuotas: ' 6 ',
          fecha: '2026-12-01',
        });

        await emitir(interaccion);

        await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
        expect(facturarSimulado).toHaveBeenCalledWith(12, {
          formaPago: 'financiado',
          planCuotas: { periodicidad: 'quincenal', numeroCuotas: 6, fechaInicio: '2026-12-01' },
          versionEsperada: VERSION,
        });
      });

      it('acepta hoy en Bogotá como primera fecha y hasta 120 cuotas', async function () {
        facturarSimulado.mockResolvedValue(FACTURA);
        const interaccion = await abrirFormulario();
        await completarPlan(interaccion, { periodicidad: 'Mensual', cuotas: '120' });

        await emitir(interaccion);

        await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
        expect(facturarSimulado).toHaveBeenCalledWith(12, {
          formaPago: 'financiado',
          planCuotas: { periodicidad: 'mensual', numeroCuotas: 120, fechaInicio: '2026-11-20' },
          versionEsperada: VERSION,
        });
      });

      it.each(['', '0', '121', '1.5', 'diez'])(
        'con el número de cuotas inválido "%s" avisa junto al campo y no envía',
        async function (cuotas) {
          const interaccion = await abrirFormulario();
          await completarPlan(interaccion, { periodicidad: 'Mensual', cuotas });

          await emitir(interaccion);

          expect(campo('Número de cuotas')).toHaveAttribute('aria-invalid', 'true');
          expect(campo('Número de cuotas')).toHaveAccessibleDescription(
            expect.stringContaining('Escribe un número entero de cuotas entre 1 y 120') as string,
          );
          expect(facturarSimulado).not.toHaveBeenCalled();
        },
      );

      it('exige elegir la periodicidad', async function () {
        const interaccion = await abrirFormulario();
        await completarPlan(interaccion, { cuotas: '3' });

        await emitir(interaccion);

        expect(
          within(formulario()).getByRole('group', { name: 'Periodicidad' }),
        ).toHaveAccessibleDescription('Elige si las cuotas son quincenales o mensuales');
        expect(facturarSimulado).not.toHaveBeenCalled();
      });

      it.each([
        ['anterior a hoy en Bogotá', '2026-11-19', 'La primera cuota no puede vencer antes de hoy'],
        ['vacía', '', 'Elige la fecha de la primera cuota'],
      ])('rechaza una primera fecha %s', async function (_caso, fecha, mensaje) {
        const interaccion = await abrirFormulario();
        await completarPlan(interaccion, { periodicidad: 'Mensual', cuotas: '3', fecha });

        await emitir(interaccion);

        expect(campo('Vencimiento de la primera cuota')).toHaveAttribute('aria-invalid', 'true');
        expect(campo('Vencimiento de la primera cuota')).toHaveAccessibleDescription(
          expect.stringContaining(mensaje) as string,
        );
        expect(facturarSimulado).not.toHaveBeenCalled();
      });

      it('muestra el error de la api y permite reintentar con el mismo plan', async function () {
        facturarSimulado
          .mockRejectedValueOnce(
            new ErrorApi(400, [
              'La fecha de inicio de las cuotas no puede ser anterior al día de emisión de la factura',
            ]),
          )
          .mockResolvedValueOnce(FACTURA);
        const interaccion = await abrirFormulario();
        await completarPlan(interaccion, { periodicidad: 'Mensual', cuotas: '3' });

        await emitir(interaccion);

        expect(await within(formulario()).findByRole('alert')).toHaveTextContent(
          'La fecha de inicio de las cuotas no puede ser anterior al día de emisión de la factura',
        );
        await emitir(interaccion);
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
        expect(facturarSimulado.mock.calls[1]).toEqual(facturarSimulado.mock.calls[0]);
      });
    });

    it('Cancelar cierra el formulario sin emitir', async function () {
      const interaccion = await abrirFormulario();

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('form', { name: 'Emitir factura' })).not.toBeInTheDocument();
      expect(facturarSimulado).not.toHaveBeenCalled();
    });
  });

  describe('éxito', function () {
    it('de contado envía la forma de pago y la versión, sin plazo, y abre la factura creada', async function () {
      facturarSimulado.mockResolvedValue(FACTURA);
      const interaccion = await abrirFormulario();

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
      expect(facturarSimulado).toHaveBeenCalledWith(12, {
        formaPago: 'contado',
        versionEsperada: VERSION,
      });
      expect(obtenerFacturaSimulado).toHaveBeenCalledWith(8);
    });

    it('mientras emite no se puede enviar dos veces', async function () {
      let responder: (factura: FacturaEmpleado) => void = function () {};
      facturarSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      const interaccion = await abrirFormulario();

      await interaccion.dblClick(
        within(formulario()).getByRole('button', { name: 'Emitir factura' }),
      );

      expect(within(formulario()).getByRole('button', { name: 'Emitiendo…' })).toBeDisabled();
      expect(facturarSimulado).toHaveBeenCalledTimes(1);
      responder(FACTURA);
      await screen.findByRole('heading', { level: 1, name: 'Factura #8' });
    });

    it('sin facturas.ver actualiza el pedido y avisa la factura emitida sin salir', async function () {
      facturarSimulado.mockResolvedValue(FACTURA);
      const perfil = crearPerfil(ENCARGADA);
      const sinVer = {
        ...perfil,
        permisos: perfil.permisos.filter(function (permiso) {
          return permiso !== 'facturas.ver';
        }),
      };
      const interaccion = await abrirFormulario(sinVer);
      obtenerSimulado.mockResolvedValue(crearPedidoEmpleado({ estado: 'facturado' }));

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));

      expect(await screen.findByText('Factura #8 emitida')).toBeInTheDocument();
      await waitFor(function () {
        expect(screen.queryByRole('button', { name: 'Facturar pedido' })).not.toBeInTheDocument();
      });
      expect(obtenerSimulado).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
      expect(obtenerFacturaSimulado).not.toHaveBeenCalled();
    });
  });

  describe('errores 409', function () {
    it('si la versión cambió muestra el pedido actualizado y avisa, sin salir', async function () {
      const actualizado = crearPedidoEmpleado({
        version: '2026-10-13T16:00:00.000Z',
        total: 99000,
      });
      facturarSimulado.mockRejectedValue(
        new ErrorApi(409, ['El pedido cambió'], { pedido: actualizado }),
      );
      const interaccion = await abrirFormulario();

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));

      expect(await screen.findByText('El pedido cambió mientras lo editabas.')).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: 'Emitir factura' })).not.toBeInTheDocument();
      expect(
        within(screen.getByRole('region', { name: 'Productos del pedido' })).getByText('$ 99.000'),
      ).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Pedido #12' })).toBeInTheDocument();
    });

    it('si el pedido ya fue facturado o cambió de estado avisa y recarga el pedido', async function () {
      facturarSimulado.mockRejectedValue(
        new ErrorApi(409, ['Este pedido ya fue facturado'], { factura: FACTURA }),
      );
      const interaccion = await abrirFormulario();
      obtenerSimulado.mockResolvedValue(crearPedidoEmpleado({ estado: 'facturado' }));

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));

      expect(await screen.findByText('Este pedido ya fue facturado')).toBeInTheDocument();
      await waitFor(function () {
        expect(screen.getByText('Este pedido ya no se puede modificar.')).toBeInTheDocument();
      });
      expect(screen.queryByRole('form', { name: 'Emitir factura' })).not.toBeInTheDocument();
    });

    it('otro error se muestra en el formulario y permite reintentar', async function () {
      facturarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló el servidor']));
      facturarSimulado.mockResolvedValue(FACTURA);
      const interaccion = await abrirFormulario();

      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));

      expect(await within(formulario()).findByRole('alert')).toHaveTextContent('Falló el servidor');
      await interaccion.click(within(formulario()).getByRole('button', { name: 'Emitir factura' }));
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Factura #8' }),
      ).toBeInTheDocument();
    });
  });
});

describe('PaginaPedidos: ir al pedido', function () {
  it('escribir el número no navega; Enter lleva al pedido, aceptando "#"', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    const enrutador = renderizarComo(DISTRIBUIDOR, '/pedidos');
    const campo = await screen.findByLabelText('Buscar cliente o pedido');

    await usuario.type(campo, '#12');

    expect(screen.getByRole('button', { name: 'Ir al pedido #12' })).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/pedidos');

    await usuario.type(campo, '{Enter}');

    expect(enrutador.state.location.pathname).toBe('/pedidos/12');
    expect(await screen.findByRole('heading', { name: 'Pedido #12' })).toBeInTheDocument();
  });

  it('elegir la opción "Ir al pedido #N" lleva al detalle', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(crearPedidoEmpleado());
    const enrutador = renderizarComo(DISTRIBUIDOR, '/pedidos');

    await usuario.type(await screen.findByLabelText('Buscar cliente o pedido'), '12');
    await usuario.click(screen.getByRole('button', { name: 'Ir al pedido #12' }));

    expect(enrutador.state.location.pathname).toBe('/pedidos/12');
    expect(await screen.findByRole('heading', { name: 'Pedido #12' })).toBeInTheDocument();
  });
});
