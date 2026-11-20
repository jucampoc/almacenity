import type {
  CuadreRegistrado,
  DetalleCuadre,
  EfectivoPendienteRepartidor,
  ResumenCuadre,
  UsuarioSesion,
} from '@almacenity/tipos';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  clavesFinanzas,
  listarCuadres,
  listarEfectivoEnRevision,
  listarRepartidoresConCuadres,
  obtenerCuadre,
  obtenerEfectivoPendiente,
  registrarCuadre,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    obtenerEfectivoPendiente: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
    registrarCuadre: vi.fn(),
    listarCuadres: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    obtenerCuadre: vi.fn(),
  };
});

const efectivo = vi.mocked(obtenerEfectivoPendiente);
const registrar = vi.mocked(registrarCuadre);
const cuadres = vi.mocked(listarCuadres);
const responsables = vi.mocked(listarRepartidoresConCuadres);
const detalle = vi.mocked(obtenerCuadre);

const ENCARGADA_SESION: UsuarioSesion = { id: 2, nombre: 'Laura Gómez', rol: 'encargada' };
const CARLOS = { id: 4, nombre: 'Carlos Pérez' };
const LAURA = { id: 2, nombre: 'Laura Gómez' };
const MARIO = { id: 1, nombre: 'Mario Ruiz' };

function grupo(
  persona: { id: number; nombre: string },
  monto: number,
): EfectivoPendienteRepartidor {
  return {
    repartidor: persona,
    montoEsperado: monto,
    cantidadPagos: 1,
    pagos: [
      {
        id: persona.id * 10,
        monto,
        fecha: '2026-11-18T14:00:00.000Z',
        factura: { numero: persona.id * 100 },
        pedido: { numero: persona.id * 1000 },
        cliente: { nombre: 'Tienda La Esquina' },
      },
    ],
  };
}

function cuadre(
  id: number,
  responsable: { id: number; nombre: string },
  registro: { id: number; nombre: string },
): ResumenCuadre {
  return {
    id,
    fecha: '2026-11-18T18:00:00.000Z',
    repartidor: responsable,
    recibidoPor: registro,
    montoEsperado: 2000,
    montoEntregado: 2000,
    diferencia: 0,
    cantidadPagos: 1,
  };
}

function region(nombre: string) {
  return screen.getByRole('region', { name: nombre });
}

describe('PaginaCobros: personas responsables del efectivo', function () {
  beforeEach(function () {
    efectivo.mockReset();
    efectivo.mockResolvedValue({
      repartidores: [grupo(CARLOS, 1000), grupo(LAURA, 2000), grupo(MARIO, 3000)],
    });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    registrar.mockReset();
    cuadres.mockReset();
    cuadres.mockResolvedValue({
      cuadres: [cuadre(31, LAURA, MARIO), cuadre(30, CARLOS, LAURA)],
      total: 2,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
    responsables.mockReset();
    responsables.mockResolvedValue([CARLOS, LAURA, MARIO]);
    detalle.mockReset();
  });

  afterEach(function () {
    vi.restoreAllMocks();
  });

  describe('efectivo pendiente', function () {
    it('agrupa el efectivo del repartidor, la encargada y el dueño como personas responsables, sin llamarlos repartidores', async function () {
      renderizarComo(ENCARGADA_SESION, '/cobros/efectivo');

      const lista = await screen.findByRole('list', {
        name: 'Efectivo pendiente por persona responsable',
      });
      const tarjetas = within(lista).getAllByRole('listitem', { name: /^Efectivo de / });
      expect(
        tarjetas.map(function (tarjeta) {
          return tarjeta.getAttribute('aria-label');
        }),
      ).toEqual(['Efectivo de Carlos Pérez', 'Efectivo de Laura Gómez', 'Efectivo de Mario Ruiz']);
      for (const tarjeta of tarjetas) {
        expect(tarjeta).toHaveTextContent(/^Persona responsable/);
      }
      expect(region('Efectivo pendiente de cuadre').textContent).not.toMatch(/repartidor/i);
    });

    it('registrar el cuadre de la encargada envía solo su identificador y actualiza las consultas', async function () {
      const usuario = userEvent.setup();
      const invalidar = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
      const registrado: CuadreRegistrado = {
        id: 40,
        fecha: '2026-11-19T15:00:00.000Z',
        repartidor: LAURA,
        montoEsperado: 2000,
        montoEntregado: 2000,
        diferencia: 0,
        cantidadPagos: 1,
        facturas: [{ numero: 200, saldo: 98000, estado: 'pendiente' }],
      };
      registrar.mockResolvedValue(registrado);
      renderizarComo(ENCARGADA_SESION, '/cobros/efectivo');
      const tarjeta = await screen.findByRole('listitem', { name: 'Efectivo de Laura Gómez' });

      await usuario.click(
        within(tarjeta).getByRole('button', { name: 'Registrar cuadre de Laura Gómez' }),
      );
      await usuario.type(within(tarjeta).getByLabelText('Monto entregado'), '2000');
      await usuario.click(within(tarjeta).getByRole('button', { name: 'Continuar' }));
      const dialogo = within(tarjeta).getByRole('alertdialog', {
        name: '¿Registrar el cuadre de Laura Gómez?',
      });
      expect(dialogo.textContent).not.toMatch(/repartidor/i);
      await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, registrar cuadre' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Cuadre de Laura Gómez registrado',
      );
      expect(registrar).toHaveBeenCalledTimes(1);
      expect(registrar).toHaveBeenCalledWith({ repartidorId: LAURA.id, montoEntregado: 2000 });
      const claves = invalidar.mock.calls.map(function ([filtro]) {
        return filtro?.queryKey;
      });
      for (const clave of [
        clavesFinanzas.efectivoPendiente,
        clavesFinanzas.facturasPorCobrar,
        clavesFinanzas.cuadres,
      ]) {
        expect(claves).toContainEqual(clave);
      }
    });
  });

  describe('historial y detalle', function () {
    it('distingue a la persona responsable de quien registró el cuadre', async function () {
      renderizarComo(ENCARGADA_SESION, '/cobros/cuadres');

      const deLaura = await screen.findByRole('listitem', { name: 'Cuadre #31' });
      expect(within(deLaura).getByRole('heading', { name: 'Laura Gómez' })).toBeInTheDocument();
      expect(deLaura).toHaveTextContent('Persona responsable');
      expect(deLaura).toHaveTextContent('Registró el cuadreMario Ruiz');
      const deCarlos = screen.getByRole('listitem', { name: 'Cuadre #30' });
      expect(within(deCarlos).getByRole('heading', { name: 'Carlos Pérez' })).toBeInTheDocument();
      expect(deCarlos).toHaveTextContent('Registró el cuadreLaura Gómez');
      expect(region('Historial de cuadres').textContent).not.toMatch(/repartidor|Recibió/i);
    });

    it('filtra por persona responsable, incluidas la encargada y el dueño', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA_SESION, '/cobros/cuadres');
      const selector = await screen.findByRole('combobox', { name: 'Persona responsable' });
      await waitFor(function () {
        expect(within(selector).getAllByRole('option')).toHaveLength(4);
      });

      await usuario.selectOptions(selector, 'Mario Ruiz');

      expect(enrutador.state.location.search).toBe(`?repartidorId=${MARIO.id}`);
      await waitFor(function () {
        expect(cuadres).toHaveBeenLastCalledWith({ repartidorId: MARIO.id, pagina: 1 });
      });
    });

    it('el detalle indica quién recibió cada pago', async function () {
      const usuario = userEvent.setup();
      const completo: DetalleCuadre = {
        ...cuadre(31, LAURA, MARIO),
        pagos: [
          {
            id: 20,
            monto: 2000,
            fecha: '2026-11-18T14:00:00.000Z',
            factura: { numero: 200 },
            pedido: { numero: 2000 },
            cliente: { id: 4, nombre: 'Tienda La Esquina' },
            recibidoPor: LAURA,
            excepcion: null,
          },
        ],
      };
      detalle.mockResolvedValue(completo);
      renderizarComo(ENCARGADA_SESION, '/cobros/cuadres');
      const tarjeta = await screen.findByRole('listitem', { name: 'Cuadre #31' });

      await usuario.click(
        within(tarjeta).getByRole('button', { name: 'Ver detalle del cuadre #31' }),
      );

      const panel = await within(tarjeta).findByRole('region', { name: 'Detalle del cuadre #31' });
      expect(await within(panel).findByRole('listitem')).toHaveTextContent(
        'Recibido por Laura Gómez',
      );
      expect(panel.textContent).not.toMatch(/repartidor/i);
    });
  });
});
