import type {
  CuadreRegistrado,
  EfectivoPendiente,
  PerfilUsuario,
  SolicitudRegistrarCuadre,
} from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import {
  clavesFinanzas,
  listarCuadres,
  listarEfectivoEnRevision,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  obtenerEfectivoPendiente,
  registrarCuadre,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearPesos } from '../../utilidades/formato';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    obtenerEfectivoPendiente: vi.fn(),
    registrarCuadre: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);
const registrarSimulado = vi.mocked(registrarCuadre);
const SOLO_CUADRES: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};
const MENSAJE_MONTO = 'Escribe un monto válido, con máximo 2 decimales';

const EFECTIVO: EfectivoPendiente = {
  repartidores: [
    {
      repartidor: { id: 4, nombre: 'Carlos Repartidor' },
      montoEsperado: 15000.3,
      cantidadPagos: 2,
      pagos: [
        {
          id: 70,
          monto: 15000.1,
          fecha: '2026-11-15T14:20:00.000Z',
          factura: { numero: 31 },
          pedido: { numero: 57 },
          cliente: { nombre: 'Tienda La Esquina' },
        },
        {
          id: 71,
          monto: 0.2,
          fecha: '2026-11-16T09:00:00.000Z',
          factura: { numero: 32 },
          pedido: { numero: 58 },
          cliente: { nombre: 'Miscelánea Don Pepe' },
        },
      ],
    },
  ],
};

function cuadre(cambios: Partial<CuadreRegistrado> = {}): CuadreRegistrado {
  return {
    id: 12,
    fecha: '2026-11-18T18:00:00.000Z',
    repartidor: { id: 4, nombre: 'Carlos Repartidor' },
    montoEsperado: 15000.3,
    montoEntregado: 14999.8,
    diferencia: -0.5,
    cantidadPagos: 2,
    facturas: [
      { numero: 31, saldo: 0, estado: 'pagada' },
      { numero: 32, saldo: 999.8, estado: 'pendiente' },
    ],
    ...cambios,
  };
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  let rechazar: (error: unknown) => void = function () {};
  const promesa = new Promise<T>(function (resolucion, rechazo) {
    resolver = resolucion;
    rechazar = rechazo;
  });
  return { promesa, resolver, rechazar };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim();
}

function tarjeta() {
  return screen.getByRole('listitem', { name: 'Efectivo de Carlos Repartidor' });
}

function formulario() {
  return within(tarjeta()).getByRole('form', { name: 'Cuadre de Carlos Repartidor' });
}

function campo() {
  return within(formulario()).getByLabelText('Monto entregado');
}

function dialogo() {
  return within(formulario()).getByRole('alertdialog');
}

function solicitudes(): SolicitudRegistrarCuadre[] {
  return registrarSimulado.mock.calls.map(function ([solicitud]) {
    return solicitud;
  });
}

async function abrir() {
  const usuario = userEvent.setup();
  renderizarComo(SOLO_CUADRES, '/cobros/efectivo');
  await screen.findByRole('listitem', { name: 'Efectivo de Carlos Repartidor' });
  await usuario.click(
    within(tarjeta()).getByRole('button', { name: 'Registrar cuadre de Carlos Repartidor' }),
  );
  return usuario;
}

async function escribir(usuario: ReturnType<typeof userEvent.setup>, monto: string) {
  await usuario.clear(campo());
  if (monto !== '') {
    await usuario.type(campo(), monto);
  }
}

async function continuar(usuario: ReturnType<typeof userEvent.setup>, monto: string) {
  await escribir(usuario, monto);
  await usuario.click(within(formulario()).getByRole('button', { name: 'Continuar' }));
}

async function confirmar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Sí, registrar cuadre' }));
}

describe('PaginaCobros: registro de cuadres', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    vi.mocked(listarCuadres).mockReset();
    vi.mocked(listarCuadres).mockResolvedValue({
      cuadres: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
    efectivoSimulado.mockReset();
    registrarSimulado.mockReset();
    efectivoSimulado.mockResolvedValue(EFECTIVO);
    registrarSimulado.mockResolvedValue(cuadre());
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('formulario y montos', function () {
    it('muestra el monto esperado y la cantidad de pagos, con el campo vacío', async function () {
      await abrir();

      expect(normalizar(formulario().textContent)).toContain(
        normalizar(`Se incluirán 2 pagos por un monto esperado de ${formatearPesos(15000.3)}.`),
      );
      expect(campo()).toHaveValue('');
      expect(campo()).toBeEnabled();
      expect(within(formulario()).queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it.each([
      ['el monto esperado', '15.000,3', 15000.3],
      ['un faltante', '14.999,8', 14999.8],
      ['un sobrante', '20000', 20000],
      ['cero', '0', 0],
      ['dos decimales', '1.234,56', 1234.56],
    ])('acepta %s y pide confirmación antes de enviar', async function (_caso, texto, valor) {
      const usuario = await abrir();

      await continuar(usuario, texto);

      expect(dialogo()).toHaveAccessibleName('¿Registrar el cuadre de Carlos Repartidor?');
      expect(normalizar(dialogo().textContent)).toContain(
        normalizar(
          `Monto esperado: ${formatearPesos(15000.3)}. Monto entregado: ${formatearPesos(valor)}.`,
        ),
      );
      expect(registrarSimulado).not.toHaveBeenCalled();

      await confirmar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(solicitudes()).toEqual([{ repartidorId: 4, montoEntregado: valor }]);
    });

    it.each([
      ['vacío', ''],
      ['negativo', '-100'],
      ['con tres decimales', '10,555'],
      ['texto', 'abc'],
    ])('rechaza un monto %s sin pedir confirmación ni enviar', async function (_caso, texto) {
      const usuario = await abrir();

      await continuar(usuario, texto);

      expect(campo()).toHaveAttribute('aria-invalid', 'true');
      expect(campo()).toHaveAccessibleDescription(MENSAJE_MONTO);
      expect(within(formulario()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('nunca envía montoEsperado ni diferencia', async function () {
      const usuario = await abrir();

      await continuar(usuario, '14.999,8');
      await confirmar(usuario);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalledTimes(1);
      });
      expect(Object.keys(solicitudes()[0]).sort()).toEqual(['montoEntregado', 'repartidorId']);
    });
  });

  describe('confirmación explícita', function () {
    it('durante la confirmación el monto queda bloqueado y Volver permite corregirlo sin enviar', async function () {
      const usuario = await abrir();
      await continuar(usuario, '14.999,8');

      expect(campo()).toBeDisabled();

      await usuario.click(within(dialogo()).getByRole('button', { name: 'Volver' }));

      expect(within(formulario()).queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(campo()).toBeEnabled();
      expect(campo()).toHaveValue('14.999,8');
      await continuar(usuario, '15.000,3');
      expect(normalizar(dialogo().textContent)).toContain(
        normalizar(`Monto entregado: ${formatearPesos(15000.3)}`),
      );
      expect(registrarSimulado).not.toHaveBeenCalled();
    });

    it('Cancelar cierra el formulario sin enviar', async function () {
      const usuario = await abrir();
      await escribir(usuario, '100');

      await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));

      expect(within(tarjeta()).queryByRole('form')).not.toBeInTheDocument();
      expect(registrarSimulado).not.toHaveBeenCalled();
    });
  });

  describe('éxito e invalidación', function () {
    it('cierra el formulario, anuncia el resultado de la api e invalida las tres consultas', async function () {
      const usuario = await abrir();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      await continuar(usuario, '14.999,8');
      efectivoSimulado.mockResolvedValue({ repartidores: [] });

      await confirmar(usuario);

      expect(await screen.findByRole('status')).toHaveTextContent(
        normalizar(
          `Cuadre de Carlos Repartidor registrado: 2 pagos, esperado ${formatearPesos(15000.3)}, entregado ${formatearPesos(14999.8)}, faltante de ${formatearPesos(0.5)}.`,
        ),
      );
      expect(
        invalidar.mock.calls.map(function ([filtro]) {
          return filtro?.queryKey;
        }),
      ).toEqual(
        expect.arrayContaining([
          clavesFinanzas.efectivoPendiente,
          clavesFinanzas.facturasPorCobrar,
          clavesFinanzas.transferenciasPendientes,
        ]),
      );
      expect(await screen.findByText('No hay efectivo pendiente de cuadre')).toBeInTheDocument();
      expect(efectivoSimulado).toHaveBeenCalledTimes(2);
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
    });

    it('si el repartidor sigue con efectivo nuevo, la tarjeta queda con el formulario cerrado', async function () {
      const usuario = await abrir();
      await continuar(usuario, '14.999,8');

      await confirmar(usuario);

      await screen.findByRole('status');
      expect(within(tarjeta()).queryByRole('form')).not.toBeInTheDocument();
      expect(
        within(tarjeta()).getByRole('button', { name: 'Registrar cuadre de Carlos Repartidor' }),
      ).toBeInTheDocument();

      await usuario.click(
        within(tarjeta()).getByRole('button', { name: 'Registrar cuadre de Carlos Repartidor' }),
      );

      expect(campo()).toHaveValue('');
    });

    it.each([
      ['un sobrante', 200.1, `sobrante de ${formatearPesos(200.1)}`],
      ['sin diferencia', 0, 'sin diferencia'],
    ])('anuncia %s con el valor devuelto por la api', async function (_caso, diferencia, texto) {
      const usuario = await abrir();
      registrarSimulado.mockResolvedValue(cuadre({ diferencia, cantidadPagos: 1 }));
      await continuar(usuario, '15.000,3');

      await confirmar(usuario);

      const aviso = await screen.findByRole('status');
      expect(normalizar(aviso.textContent)).toContain(normalizar(texto));
      expect(normalizar(aviso.textContent)).toContain('1 pago,');
    });
  });

  describe('errores y reintento', function () {
    it('un error muestra el mensaje en la confirmación, conserva el monto y permite reintentar', async function () {
      const usuario = await abrir();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      registrarSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce(cuadre());
      await continuar(usuario, '14.999,8');

      await confirmar(usuario);

      expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Error del servidor');
      expect(campo()).toHaveValue('14.999,8');
      expect(invalidar).not.toHaveBeenCalled();
      expect(within(dialogo()).getByRole('button', { name: 'Sí, registrar cuadre' })).toBeEnabled();

      await confirmar(usuario);

      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(solicitudes()).toEqual([
        { repartidorId: 4, montoEntregado: 14999.8 },
        { repartidorId: 4, montoEntregado: 14999.8 },
      ]);
    });

    it('un 409 muestra el mensaje, conserva el monto y refresca las consultas financieras', async function () {
      const usuario = await abrir();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const mensaje =
        'La factura #31 está anulada y tiene efectivo pendiente; revísala antes de cuadrar';
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(409, [mensaje]));
      await continuar(usuario, '14.999,8');

      await confirmar(usuario);

      expect(await within(dialogo()).findByRole('alert')).toHaveTextContent(mensaje);
      expect(
        within(screen.getByRole('region', { name: 'Efectivo pendiente de cuadre' })).getAllByRole(
          'alert',
        )[0],
      ).toHaveTextContent(`No se pudo registrar el cuadre de Carlos Repartidor: ${mensaje}`);
      expect(campo()).toHaveValue('14.999,8');
      expect(
        invalidar.mock.calls.map(function ([filtro]) {
          return filtro?.queryKey;
        }),
      ).toContainEqual(clavesFinanzas.todas);
      await waitFor(function () {
        expect(efectivoSimulado).toHaveBeenCalledTimes(2);
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('si el 409 refleja que ya no hay efectivo, la tarjeta desaparece y el aviso de la sección queda', async function () {
      const usuario = await abrir();
      const mensaje = 'Este repartidor no tiene efectivo pendiente de cuadre';
      registrarSimulado.mockRejectedValueOnce(new ErrorApi(409, [mensaje]));
      await continuar(usuario, '15.000,3');
      efectivoSimulado.mockResolvedValue({ repartidores: [] });

      await confirmar(usuario);

      expect(await screen.findByText('No hay efectivo pendiente de cuadre')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        `No se pudo registrar el cuadre de Carlos Repartidor: ${mensaje}`,
      );
    });
  });

  describe('envíos duplicados', function () {
    it('mientras procesa deshabilita campo y botones, y un doble clic envía una sola vez', async function () {
      const usuario = await abrir();
      const espera = pendiente<CuadreRegistrado>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await continuar(usuario, '14.999,8');
      const boton = within(dialogo()).getByRole('button', { name: 'Sí, registrar cuadre' });

      await usuario.dblClick(boton);

      expect(within(dialogo()).getByRole('button', { name: 'Registrando…' })).toBeDisabled();
      expect(within(dialogo()).getByRole('button', { name: 'Volver' })).toBeDisabled();
      expect(campo()).toBeDisabled();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);

      espera.resolver(cuadre());

      expect(await screen.findByRole('status')).toBeInTheDocument();
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
    });

    it('dos clics en el mismo instante envían una sola vez', async function () {
      const usuario = await abrir();
      const espera = pendiente<CuadreRegistrado>();
      registrarSimulado.mockReturnValueOnce(espera.promesa);
      await continuar(usuario, '14.999,8');
      const boton = within(dialogo()).getByRole('button', { name: 'Sí, registrar cuadre' });

      fireEvent.click(boton);
      fireEvent.click(boton);

      await waitFor(function () {
        expect(registrarSimulado).toHaveBeenCalled();
      });
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(registrarSimulado).toHaveBeenCalledTimes(1);
      espera.resolver(cuadre());
      await screen.findByRole('status');
    });
  });
});
