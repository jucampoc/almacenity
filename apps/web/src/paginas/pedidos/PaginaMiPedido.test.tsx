import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  CuotaFacturaConEstado,
  EstadoPedido,
  PlanCuotasConEstado,
  VarianteCarrito,
} from '@almacenity/tipos';
import { listarVariantesCarrito } from '../../api/catalogo';
import { ErrorApi } from '../../api/cliente';
import { listarMisPedidos, obtenerMiPedido } from '../../api/ventas';
import { CLAVE_CARRITO, leerCarrito } from '../../carrito/almacenamiento';
import { cargarCarrito, crearLineaCarrito, renderizarComo } from '../../pruebas/catalogo';
import { CLIENTE, crearDetalle, crearPaginaPedidos, crearResumen } from '../../pruebas/pedidos';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarMisPedidos: vi.fn(), obtenerMiPedido: vi.fn() };
});

vi.mock('../../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerMiPedido);
const listarVariantesSimulado = vi.mocked(listarVariantesCarrito);

const FACTURA = {
  numero: 12,
  fecha: '2026-10-14T15:00:00.000Z',
  formaPago: 'financiado' as const,
  plazoDias: 30,
  fechaVencimiento: '2026-11-13T05:00:00.000Z',
  total: 73700,
  saldo: 20000,
  estado: 'pendiente' as const,
};

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function variante(varianteId: number, cambios: Partial<VarianteCarrito> = {}): VarianteCarrito {
  return {
    varianteId,
    productoId: varianteId * 10,
    codigo: `P-${varianteId}`,
    nombre: `Producto ${varianteId}`,
    variante: null,
    codigoVariante: null,
    precio: 1000,
    precioNormal: 1000,
    descuentoPorcentaje: null,
    disponible: 50,
    fotoMiniatura: null,
    ...cambios,
  };
}

async function abrir(estado: EstadoPedido) {
  obtenerSimulado.mockResolvedValue(crearDetalle({ estado }));
  renderizarComo(CLIENTE, '/mis-pedidos/7');
  return screen.findByRole('heading', { name: 'Pedido #7' });
}

function pasos() {
  return within(screen.getByRole('list', { name: 'Seguimiento del pedido' })).getAllByRole(
    'listitem',
  );
}

function pasoActual() {
  return pasos().filter(function (paso) {
    return paso.getAttribute('aria-current') === 'step';
  });
}

describe('PaginaMiPedido', function () {
  beforeEach(function () {
    localStorage.clear();
    obtenerSimulado.mockReset();
    listarVariantesSimulado.mockReset();
    vi.mocked(listarMisPedidos).mockResolvedValue(crearPaginaPedidos([crearResumen()]));
  });

  it('muestra el encabezado, las líneas con el precio copiado, la nota y el total', async function () {
    await abrir('pendiente');

    expect(obtenerSimulado).toHaveBeenCalledWith(7);
    expect(document.title).toBe('Pedido #7 · Almacenity');
    expect(screen.getByText(formatearFecha('2026-10-13T15:00:00.000Z'))).toBeInTheDocument();
    const productos = screen.getByRole('region', { name: 'Productos del pedido' });
    const toalla = within(productos).getByRole('listitem', { name: 'Toalla de baño (Azul)' });
    const textoToalla = normalizar(toalla.textContent);
    expect(textoToalla).toContain('P-007');
    expect(textoToalla).toContain('Azul');
    expect(textoToalla).toContain(`2 × ${normalizar(formatearPesos(22000))}`);
    expect(textoToalla).toContain(normalizar(formatearPesos(44000)));
    const escoba = within(productos).getByRole('listitem', { name: 'Escoba plástica' });
    expect(normalizar(escoba.textContent)).toContain('P-001');
    expect(within(productos).getByText('Entregar en la tarde')).toBeInTheDocument();
    expect(normalizar(productos.textContent)).toContain(normalizar(formatearPesos(73700)));
  });

  it.each([
    ['pendiente', 'En revisión', []],
    ['facturado', 'Confirmado', ['En revisión']],
    ['entregado', 'Entregado', ['En revisión', 'Confirmado', 'Empacado', 'En camino']],
  ] as const)(
    'con estado %s la línea de tiempo marca "%s" como actual',
    async function (estado, actual, completados) {
      await abrir(estado);

      expect(
        pasos().map(function (paso) {
          return paso.textContent?.replace(/ \(.*\)$/, '');
        }),
      ).toEqual(['En revisión', 'Confirmado', 'Empacado', 'En camino', 'Entregado']);
      expect(pasoActual()).toHaveLength(1);
      expect(pasoActual()[0]).toHaveTextContent(`${actual} (estado actual)`);
      for (const paso of pasos()) {
        const nombre = paso.textContent?.replace(/ \(.*\)$/, '') ?? '';
        if ((completados as readonly string[]).includes(nombre)) {
          expect(paso).toHaveTextContent('(completado)');
        } else if (nombre !== actual) {
          expect(paso).toHaveTextContent('(pendiente)');
        }
      }
    },
  );

  it('un pedido cancelado muestra el aviso en lugar de la línea de tiempo', async function () {
    await abrir('cancelado');

    expect(screen.getByText('Este pedido fue cancelado')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Seguimiento del pedido' })).not.toBeInTheDocument();
  });

  it('sin factura muestra que aparecerá cuando la bodega confirme', async function () {
    await abrir('pendiente');

    expect(
      within(screen.getByRole('region', { name: 'Factura' })).getByText(
        'La factura aparecerá cuando la bodega confirme tu pedido.',
      ),
    ).toBeInTheDocument();
  });

  it('con factura financiada muestra número, forma de pago, vencimiento y saldo', async function () {
    obtenerSimulado.mockResolvedValue(crearDetalle({ estado: 'facturado', factura: FACTURA }));
    renderizarComo(CLIENTE, '/mis-pedidos/7');

    const factura = await screen.findByRole('region', { name: 'Factura' });
    const texto = normalizar(factura.textContent);
    expect(texto).toContain('#12');
    expect(texto).toContain('Financiado');
    expect(texto).toContain(normalizar(formatearFecha(FACTURA.fechaVencimiento)));
    expect(texto).toContain(normalizar(formatearPesos(20000)));
    expect(texto).not.toContain('La factura aparecerá');
  });

  it('con factura de contado no muestra vencimiento', async function () {
    obtenerSimulado.mockResolvedValue(
      crearDetalle({
        estado: 'facturado',
        factura: { ...FACTURA, formaPago: 'contado', plazoDias: null, fechaVencimiento: null },
      }),
    );
    renderizarComo(CLIENTE, '/mis-pedidos/7');

    const factura = await screen.findByRole('region', { name: 'Factura' });
    expect(factura).toHaveTextContent('Contado');
    expect(within(factura).queryByText('Vence')).not.toBeInTheDocument();
  });

  describe('plan de cuotas', function () {
    const FECHAS = ['2026-10-01', '2026-11-01', '2026-12-01'];
    const VENCIMIENTOS = [
      '2026-10-02T04:59:59.999Z',
      '2026-11-02T04:59:59.999Z',
      '2026-12-02T04:59:59.999Z',
    ];

    function cuota(numero: number, cambios: Partial<CuotaFacturaConEstado> = {}) {
      return {
        numero,
        fecha: FECHAS[numero - 1],
        vencimiento: VENCIMIENTOS[numero - 1],
        monto: 10000,
        pagado: 0,
        credito: 0,
        enVerificacion: 0,
        saldo: 10000,
        porCobrar: 10000,
        vencida: false,
        estado: 'pendiente' as const,
        ...cambios,
      };
    }

    const PLAN: PlanCuotasConEstado = {
      periodicidad: 'mensual',
      numeroCuotas: 3,
      fechaInicio: '2026-10-01',
      cuotas: [
        cuota(1, { pagado: 7000, credito: 3000, saldo: 0, porCobrar: 0, estado: 'cubierta' }),
        cuota(2, { enVerificacion: 10000, porCobrar: 0, estado: 'en_verificacion' }),
        cuota(3, { pagado: 2500.5, saldo: 7499.5, porCobrar: 7499.5, estado: 'parcial' }),
      ],
    };

    function tarjetas() {
      return within(screen.getByRole('list', { name: 'Calendario de cuotas' })).getAllByRole(
        'listitem',
      );
    }

    it('muestra las cuotas con los importes y estados que envía el servidor', async function () {
      obtenerSimulado.mockResolvedValue(
        crearDetalle({ estado: 'entregado', factura: FACTURA, planCuotas: PLAN }),
      );
      renderizarComo(CLIENTE, '/mis-pedidos/7');

      await screen.findByRole('region', { name: 'Cuotas' });

      const [cubierta, verificacion, parcial] = tarjetas();
      expect(normalizar(cubierta.textContent)).toBe(
        normalizar(
          `Cuota 1Cubierta con créditoVence el ${formatearFecha(PLAN.cuotas[0].vencimiento)}Monto${formatearPesos(10000)}Pagado${formatearPesos(7000)}Crédito${formatearPesos(3000)}Por pagar${formatearPesos(0)}`,
        ),
      );
      expect(verificacion).toHaveTextContent('En verificación');
      expect(normalizar(verificacion.textContent)).toContain(
        normalizar(`En verificación${formatearPesos(10000)}`),
      );
      expect(normalizar(parcial.textContent)).toContain(
        normalizar(`Pagado${formatearPesos(2500.5)}`),
      );
      expect(within(parcial).getByText('Abono parcial')).toBeInTheDocument();
      expect(within(parcial).queryByText('Crédito')).not.toBeInTheDocument();
    });

    it('destaca como próxima la primera cuota con importe por pagar, aunque haya otras antes', async function () {
      obtenerSimulado.mockResolvedValue(
        crearDetalle({ estado: 'entregado', factura: FACTURA, planCuotas: PLAN }),
      );
      renderizarComo(CLIENTE, '/mis-pedidos/7');

      const proxima = await screen.findByRole('region', { name: 'Próxima cuota' });

      const texto = normalizar(proxima.textContent);
      expect(texto).toContain('Cuota3 de 3');
      expect(texto).toContain(`Vence el${normalizar(formatearFecha(PLAN.cuotas[2].vencimiento))}`);
      expect(texto).toContain(`Por pagar${normalizar(formatearPesos(7499.5))}`);
      expect(
        tarjetas().map(function (tarjeta) {
          return tarjeta.getAttribute('aria-current');
        }),
      ).toEqual([null, null, 'true']);
    });

    it.each([
      [
        'con una cuota en verificación avisa que el saldo se actualizará al confirmar las transferencias',
        PLAN.cuotas.slice(0, 2),
        'Tienes transferencias en verificación. El saldo se actualizará cuando se confirmen.',
      ],
      [
        'sin cuotas en verificación indica que no queda importe por pagar',
        [PLAN.cuotas[0], cuota(2, { pagado: 10000, saldo: 0, porCobrar: 0, estado: 'pagada' })],
        'No tienes cuotas pendientes por pagar.',
      ],
    ])(
      'sin importe por pagar, %s y no destaca ninguna cuota',
      async function (_caso, cuotas, aviso) {
        obtenerSimulado.mockResolvedValue(
          crearDetalle({
            estado: 'entregado',
            factura: FACTURA,
            planCuotas: { ...PLAN, cuotas, numeroCuotas: 2 },
          }),
        );
        renderizarComo(CLIENTE, '/mis-pedidos/7');

        const seccion = await screen.findByRole('region', { name: 'Cuotas' });

        expect(within(seccion).getByText(aviso)).toBeInTheDocument();
        expect(normalizar(seccion.textContent)).not.toContain(
          aviso === 'No tienes cuotas pendientes por pagar.'
            ? 'transferencias en verificación'
            : 'No tienes cuotas pendientes',
        );
        expect(screen.queryByRole('region', { name: 'Próxima cuota' })).not.toBeInTheDocument();
        expect(
          tarjetas().every(function (tarjeta) {
            return !tarjeta.hasAttribute('aria-current');
          }),
        ).toBe(true);
      },
    );

    it.each([
      ['un pedido facturado sin plan', { factura: FACTURA, planCuotas: null }],
      ['un pedido sin factura vigente', { factura: null, planCuotas: PLAN }],
    ])('%s no muestra cuotas y conserva la factura', async function (_caso, cambios) {
      obtenerSimulado.mockResolvedValue(crearDetalle({ estado: 'entregado', ...cambios }));
      renderizarComo(CLIENTE, '/mis-pedidos/7');

      await screen.findByRole('region', { name: 'Factura' });

      expect(screen.queryByRole('region', { name: 'Cuotas' })).not.toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Calendario de cuotas' })).not.toBeInTheDocument();
    });
  });

  it('un 404 muestra "No encontramos este pedido" con enlace a mis pedidos', async function () {
    obtenerSimulado.mockRejectedValue(new ErrorApi(404, ['El pedido no existe']));
    renderizarComo(CLIENTE, '/mis-pedidos/99');

    expect(
      await screen.findByRole('heading', { name: 'No encontramos este pedido' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mis pedidos' })).toHaveAttribute(
      'href',
      '/mis-pedidos',
    );
  });

  it('otro error muestra el mensaje con reintento', async function () {
    obtenerSimulado.mockRejectedValue(new ErrorApi(503, ['No se pudo conectar con el servidor']));
    renderizarComo(CLIENTE, '/mis-pedidos/7');

    const alerta = await screen.findByRole('alert');
    expect(within(alerta).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('"Volver a mis pedidos" conserva el filtro del listado', async function () {
    const usuario = userEvent.setup();
    obtenerSimulado.mockResolvedValue(crearDetalle());
    renderizarComo(CLIENTE, '/mis-pedidos?estado=pendiente');

    await usuario.click(await screen.findByRole('link', { name: /^Pedido #7,/ }));

    await screen.findByRole('heading', { name: 'Pedido #7' });
    expect(screen.getByRole('link', { name: 'Volver a mis pedidos' })).toHaveAttribute(
      'href',
      '/mis-pedidos?estado=pendiente',
    );
  });

  it('al entrar directo, "Volver a mis pedidos" lleva al listado sin filtro', async function () {
    await abrir('pendiente');

    expect(screen.getByRole('link', { name: 'Volver a mis pedidos' })).toHaveAttribute(
      'href',
      '/mis-pedidos',
    );
  });

  describe('volver a pedir', function () {
    it('agrega las líneas, revalida y muestra en el carrito los cambios frente al pedido', async function () {
      const usuario = userEvent.setup();
      cargarCarrito([crearLineaCarrito({ cantidad: 2 })]);
      obtenerSimulado.mockResolvedValue(
        crearDetalle({
          estado: 'entregado',
          lineas: [
            ...crearDetalle().lineas,
            {
              varianteId: 3,
              codigo: 'P-003',
              nombre: 'Olla de aluminio 20 cm',
              variante: null,
              cantidad: 1,
              precioUnitario: 42000,
              subtotal: 42000,
            },
          ],
        }),
      );
      listarVariantesSimulado.mockResolvedValue([
        variante(1, { codigo: 'P-001', nombre: 'Escoba plástica', precio: 9950, disponible: 40 }),
        variante(8, {
          codigo: 'P-007',
          nombre: 'Toalla de baño',
          variante: 'Azul',
          precio: 22000,
          disponible: 1,
          fotoMiniatura: '/azul-m.webp',
        }),
      ]);
      const enrutador = renderizarComo(CLIENTE, '/mis-pedidos/7');
      await screen.findByRole('heading', { name: 'Pedido #7' });

      await usuario.click(screen.getByRole('button', { name: 'Volver a pedir' }));

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/catalogo/carrito');
      });
      const aviso = await screen.findByText('Agregamos 3 productos de tu pedido #7 al carrito.');
      const contenedor = aviso.closest('[role="status"]') as HTMLElement;
      const textoAviso = normalizar(contenedor.textContent);
      expect(textoAviso).toContain(
        normalizar(
          `el precio de Escoba plástica cambió de ${formatearPesos(9900)} a ${formatearPesos(9950)}`,
        ),
      );
      expect(textoAviso).toContain('la cantidad de Toalla de baño (Azul) se limitó a 1');
      expect(textoAviso).toContain('Olla de aluminio 20 cm ya no está disponible');
      expect(listarVariantesSimulado.mock.calls[0][0]).toEqual([1, 8, 3]);
      const carrito = leerCarrito();
      expect(
        carrito.map(function (linea) {
          return [linea.varianteId, linea.cantidad, linea.precio, linea.noDisponible];
        }),
      ).toEqual([
        [1, 5, 9950, false],
        [8, 1, 22000, false],
        [3, 1, 42000, true],
      ]);
      expect(carrito[1]).toMatchObject({ productoId: 80, fotoMiniatura: '/azul-m.webp' });
      expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('5');
    });

    it('respeta el límite de 50 productos del carrito', async function () {
      const usuario = userEvent.setup();
      cargarCarrito(
        Array.from({ length: 49 }, function (_valor, indice) {
          return crearLineaCarrito({
            varianteId: 100 + indice,
            nombre: `Producto ${100 + indice}`,
          });
        }),
      );
      obtenerSimulado.mockResolvedValue(crearDetalle());
      listarVariantesSimulado.mockImplementation(function (ids) {
        return Promise.resolve(
          ids.map(function (id) {
            return variante(id, { nombre: `Producto ${id}`, precio: 9900 });
          }),
        );
      });
      renderizarComo(CLIENTE, '/mis-pedidos/7');
      await screen.findByRole('heading', { name: 'Pedido #7' });

      await usuario.click(screen.getByRole('button', { name: 'Volver a pedir' }));

      const aviso = await screen.findByText(
        'Agregamos 1 producto de tu pedido #7 al carrito.',
        undefined,
        { timeout: 5000 },
      );
      expect(aviso.closest('[role="status"]')).toHaveTextContent(
        '1 producto no cupo: el carrito admite hasta 50 productos.',
      );
      expect(leerCarrito()).toHaveLength(50);
      expect(localStorage.getItem(CLAVE_CARRITO)).not.toBeNull();
    });
  });
});
