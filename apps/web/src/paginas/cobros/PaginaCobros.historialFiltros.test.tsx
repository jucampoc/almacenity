import type { PaginaCuadres, PerfilUsuario, ResumenCuadre, UsuarioSesion } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarCuadres,
  listarEfectivoEnRevision,
  listarFacturasPorCobrar,
  listarRepartidoresConCuadres,
  listarTransferenciasEnRevision,
  listarTransferenciasPendientes,
  obtenerEfectivoPendiente,
} from '../../api/finanzas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/finanzas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/finanzas')>();
  return {
    ...original,
    listarCuadres: vi.fn(),
    listarFacturasPorCobrar: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const cuadresSimulado = vi.mocked(listarCuadres);
const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);
const transferenciasSimulado = vi.mocked(listarTransferenciasPendientes);
const SOLO_CUADRES: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada', rol: 'encargada' };
const MENSAJE_RANGO = 'La fecha desde no puede ser posterior a la fecha hasta';

function crearCuadre(id: number): ResumenCuadre {
  return {
    id,
    fecha: '2026-11-18T19:00:00.000Z',
    repartidor: { id: 4, nombre: 'Carlos Repartidor' },
    recibidoPor: { id: 2, nombre: 'Laura Encargada' },
    montoEsperado: 1000,
    montoEntregado: 1000,
    diferencia: 0,
    cantidadPagos: 1,
  };
}

function pagina(ids: number[], cambios: Partial<PaginaCuadres> = {}): PaginaCuadres {
  return {
    cuadres: ids.map(crearCuadre),
    total: ids.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    ...cambios,
  };
}

function seccion() {
  return screen.getByRole('region', { name: 'Historial de cuadres' });
}

function campo(nombre: 'Desde' | 'Hasta') {
  return within(seccion()).getByLabelText(nombre);
}

function idsVisibles() {
  return within(within(seccion()).getByRole('list', { name: 'Historial de cuadres' }))
    .getAllByRole('listitem', { name: /^Cuadre #/ })
    .map(function (item) {
      return item.getAttribute('aria-label');
    });
}

function abrir(ruta = '/cobros/cuadres', usuario: UsuarioSesion | PerfilUsuario = SOLO_CUADRES) {
  return renderizarComo(usuario, ruta);
}

describe('PaginaCobros: filtros del historial de cuadres', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarRepartidoresConCuadres).mockReset();
    vi.mocked(listarRepartidoresConCuadres).mockResolvedValue([]);
    cuadresSimulado.mockReset();
    efectivoSimulado.mockReset();
    transferenciasSimulado.mockReset();
    vi.mocked(listarFacturasPorCobrar).mockReset();
    cuadresSimulado.mockResolvedValue(pagina([12]));
    efectivoSimulado.mockResolvedValue({ repartidores: [] });
    transferenciasSimulado.mockResolvedValue({
      transferencias: [],
      total: 0,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 0,
    });
  });

  describe('leer filtros', function () {
    it('sin filtros consulta solo la primera página', async function () {
      abrir();

      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(campo('Desde')).toHaveValue('');
      expect(campo('Hasta')).toHaveValue('');
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ pagina: 1 });
    });

    it('lee desde y hasta de la URL y los envía a la api', async function () {
      abrir('/cobros/cuadres?desde=2026-11-01&hasta=2026-11-30');

      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(campo('Desde')).toHaveValue('2026-11-01');
      expect(campo('Hasta')).toHaveValue('2026-11-30');
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({
        desde: '2026-11-01',
        hasta: '2026-11-30',
        pagina: 1,
      });
    });

    it.each([
      ['un día inexistente', '?desde=2026-02-30'],
      ['un formato distinto', '?desde=01/11/2026&hasta=2026-13-01'],
      ['texto', '?hasta=abc'],
    ])('ignora %s en la URL y consulta sin esa fecha', async function (_caso, consulta) {
      abrir(`/cobros/cuadres${consulta}`);

      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(campo('Desde')).toHaveValue('');
      expect(campo('Hasta')).toHaveValue('');
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ pagina: 1 });
    });
  });

  describe('cambiar filtros', function () {
    it('cambiar Desde actualiza la URL y consulta solo el historial desde la primera página', async function () {
      const enrutador = abrir();
      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      cuadresSimulado.mockResolvedValue(pagina([20]));

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-01' } });

      expect(await screen.findByRole('listitem', { name: 'Cuadre #20' })).toBeInTheDocument();
      expect(enrutador.state.location.search).toBe('?desde=2026-11-01');
      expect(cuadresSimulado).toHaveBeenLastCalledWith({ desde: '2026-11-01', pagina: 1 });
      expect(efectivoSimulado).not.toHaveBeenCalled();
    });

    it('combina Desde y Hasta y muestra el vacío propio del rango', async function () {
      const enrutador = abrir();
      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      cuadresSimulado.mockResolvedValue(pagina([]));

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-01' } });
      fireEvent.change(campo('Hasta'), { target: { value: '2026-11-15' } });

      expect(await screen.findByText('No hay cuadres con estos filtros')).toBeInTheDocument();
      expect(enrutador.state.location.search).toBe('?desde=2026-11-01&hasta=2026-11-15');
      expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({
        desde: '2026-11-01',
        hasta: '2026-11-15',
        pagina: 1,
      });
    });

    it('vaciar una fecha la quita de la URL y de la consulta', async function () {
      const enrutador = abrir('/cobros/cuadres?desde=2026-11-01&hasta=2026-11-30');
      await screen.findByRole('listitem', { name: 'Cuadre #12' });

      fireEvent.change(campo('Desde'), { target: { value: '' } });

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('?hasta=2026-11-30');
      });
      await waitFor(function () {
        expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({
          hasta: '2026-11-30',
          pagina: 1,
        });
      });
    });

    it('cambiar filtros no consulta el efectivo ni las transferencias', async function () {
      abrir('/cobros/cuadres', ENCARGADA);
      await screen.findByRole('listitem', { name: 'Cuadre #12' });

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-01' } });
      fireEvent.change(campo('Hasta'), { target: { value: '2026-11-30' } });

      await waitFor(function () {
        expect(cuadresSimulado).toHaveBeenCalledTimes(3);
      });
      expect(efectivoSimulado).not.toHaveBeenCalled();
      expect(transferenciasSimulado).not.toHaveBeenCalled();
    });
  });

  describe('rango inválido', function () {
    it('un rango invertido en la URL muestra el error y no consulta', async function () {
      abrir('/cobros/cuadres?desde=2026-11-30&hasta=2026-11-01');

      expect(await within(seccion()).findByRole('alert')).toHaveTextContent(MENSAJE_RANGO);
      expect(campo('Desde')).toHaveAttribute('aria-invalid', 'true');
      expect(campo('Hasta')).toHaveAttribute('aria-invalid', 'true');
      expect(campo('Desde')).toHaveAccessibleDescription(MENSAJE_RANGO);
      expect(within(seccion()).queryByRole('status')).not.toBeInTheDocument();
      expect(within(seccion()).queryByRole('list')).not.toBeInTheDocument();
      expect(cuadresSimulado).not.toHaveBeenCalled();
    });

    it('invertir el rango desde los campos no consulta y corregirlo vuelve a consultar', async function () {
      abrir('/cobros/cuadres?hasta=2026-11-10');
      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-20' } });

      expect(await within(seccion()).findByRole('alert')).toHaveTextContent(MENSAJE_RANGO);
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-05' } });

      await waitFor(function () {
        expect(cuadresSimulado).toHaveBeenCalledTimes(2);
      });
      expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({
        desde: '2026-11-05',
        hasta: '2026-11-10',
        pagina: 1,
      });
      expect(within(seccion()).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('un mismo día en ambos campos es válido', async function () {
      abrir('/cobros/cuadres?desde=2026-11-10&hasta=2026-11-10');

      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(within(seccion()).queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('paginación', function () {
    it('Cargar más conserva los filtros', async function () {
      const usuario = userEvent.setup();
      cuadresSimulado
        .mockResolvedValueOnce(pagina([9], { total: 2, totalPaginas: 2 }))
        .mockResolvedValueOnce(pagina([8], { total: 2, pagina: 2, totalPaginas: 2 }));
      abrir('/cobros/cuadres?desde=2026-11-01&hasta=2026-11-30');
      await screen.findByRole('listitem', { name: 'Cuadre #9' });

      await usuario.click(within(seccion()).getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('listitem', { name: 'Cuadre #8' })).toBeInTheDocument();
      expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({
        desde: '2026-11-01',
        hasta: '2026-11-30',
        pagina: 2,
      });
      expect(idsVisibles()).toEqual(['Cuadre #9', 'Cuadre #8']);
    });

    it('cambiar un filtro reinicia la paginación, también al volver a un filtro anterior', async function () {
      const usuario = userEvent.setup();
      cuadresSimulado.mockImplementation(function (filtro) {
        if (filtro?.desde) {
          return Promise.resolve(pagina([30]));
        }
        return Promise.resolve(
          filtro?.pagina === 2
            ? pagina([2], { total: 2, pagina: 2, totalPaginas: 2 })
            : pagina([1], { total: 2, totalPaginas: 2 }),
        );
      });
      abrir();
      await screen.findByRole('listitem', { name: 'Cuadre #1' });
      await usuario.click(within(seccion()).getByRole('button', { name: 'Cargar más' }));
      await screen.findByRole('listitem', { name: 'Cuadre #2' });

      fireEvent.change(campo('Desde'), { target: { value: '2026-11-01' } });

      expect(await screen.findByRole('listitem', { name: 'Cuadre #30' })).toBeInTheDocument();
      expect(idsVisibles()).toEqual(['Cuadre #30']);
      expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({
        desde: '2026-11-01',
        pagina: 1,
      });

      fireEvent.change(campo('Desde'), { target: { value: '' } });

      expect(await screen.findByRole('listitem', { name: 'Cuadre #1' })).toBeInTheDocument();
      expect(idsVisibles()).toEqual(['Cuadre #1']);
      expect(within(seccion()).getByRole('button', { name: 'Cargar más' })).toBeInTheDocument();
      expect(cuadresSimulado.mock.lastCall?.[0]).toStrictEqual({ pagina: 1 });
    });
  });
});
