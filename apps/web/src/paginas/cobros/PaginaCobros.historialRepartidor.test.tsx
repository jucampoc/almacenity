import type { PaginaCuadres, PerfilUsuario, ResumenCuadre } from '@almacenity/tipos';
import { PERMISOS_POR_ROL } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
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
    listarRepartidoresConCuadres: vi.fn(),
    listarTransferenciasPendientes: vi.fn(),
    obtenerEfectivoPendiente: vi.fn(),
    listarTransferenciasEnRevision: vi.fn(),
    listarEfectivoEnRevision: vi.fn(),
  };
});

const cuadresSimulado = vi.mocked(listarCuadres);
const repartidoresSimulado = vi.mocked(listarRepartidoresConCuadres);
const efectivoSimulado = vi.mocked(obtenerEfectivoPendiente);
const SOLO_CUADRES: PerfilUsuario = {
  id: 3,
  nombre: 'Empacador',
  rol: 'empacador',
  permisos: [...PERMISOS_POR_ROL.empacador, 'cuadres.registrar'],
};
const REPARTIDORES = [
  { id: 6, nombre: 'Álvaro Mensajero' },
  { id: 4, nombre: 'Carlos Repartidor' },
];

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

function selector() {
  return within(seccion()).getByRole('combobox', { name: 'Persona responsable' });
}

function opciones() {
  return within(selector())
    .getAllByRole('option')
    .map(function (opcion) {
      return opcion.textContent;
    });
}

function idsVisibles() {
  return within(within(seccion()).getByRole('list', { name: 'Historial de cuadres' }))
    .getAllByRole('listitem', { name: /^Cuadre #/ })
    .map(function (item) {
      return item.getAttribute('aria-label');
    });
}

function ultimaConsulta() {
  return cuadresSimulado.mock.lastCall?.[0];
}

async function abrir(ruta = '/cobros/cuadres') {
  const usuario = userEvent.setup();
  const enrutador = renderizarComo(SOLO_CUADRES, ruta);
  await screen.findByRole('option', { name: 'Carlos Repartidor' });
  return { usuario, enrutador };
}

describe('PaginaCobros: filtro de repartidor del historial', function () {
  beforeEach(function () {
    vi.mocked(listarTransferenciasEnRevision).mockReset();
    vi.mocked(listarTransferenciasEnRevision).mockResolvedValue({ pagos: [] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    cuadresSimulado.mockReset();
    repartidoresSimulado.mockReset();
    efectivoSimulado.mockReset();
    vi.mocked(listarFacturasPorCobrar).mockReset();
    vi.mocked(listarTransferenciasPendientes).mockReset();
    cuadresSimulado.mockResolvedValue(pagina([12]));
    repartidoresSimulado.mockResolvedValue(REPARTIDORES);
    efectivoSimulado.mockResolvedValue({ repartidores: [] });
  });

  describe('URL', function () {
    it('carga los repartidores en el selector con Todos por defecto y sin filtro', async function () {
      await abrir();

      expect(opciones()).toEqual(['Todos', 'Álvaro Mensajero', 'Carlos Repartidor']);
      expect(selector()).toHaveValue('');
      expect(selector().className).toContain('min-h-12');
      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ pagina: 1 });
    });

    it('lee ?repartidorId= y lo envía a la api', async function () {
      await abrir('/cobros/cuadres?repartidorId=4');

      expect(selector()).toHaveValue('4');
      await screen.findByRole('listitem', { name: 'Cuadre #12' });
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ repartidorId: 4, pagina: 1 });
    });

    it.each(['abc', '0', '-4', '1.5', '2147483648'])(
      'ignora un repartidorId inválido (%s)',
      async function (valor) {
        await abrir(`/cobros/cuadres?repartidorId=${valor}`);

        expect(selector()).toHaveValue('');
        await screen.findByRole('listitem', { name: 'Cuadre #12' });
        expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ pagina: 1 });
      },
    );

    it('un repartidor de la URL que no está en la lista se conserva como opción', async function () {
      await abrir('/cobros/cuadres?repartidorId=99');

      expect(selector()).toHaveValue('99');
      expect(opciones()).toContain('Persona #99');
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ repartidorId: 99, pagina: 1 });
    });

    it('elegir un repartidor lo pone en la URL y elegir Todos lo quita', async function () {
      const { usuario, enrutador } = await abrir();
      await screen.findByRole('listitem', { name: 'Cuadre #12' });

      await usuario.selectOptions(selector(), 'Álvaro Mensajero');

      expect(enrutador.state.location.search).toBe('?repartidorId=6');
      await waitFor(function () {
        expect(ultimaConsulta()).toStrictEqual({ repartidorId: 6, pagina: 1 });
      });

      await usuario.selectOptions(selector(), 'Todos');

      expect(enrutador.state.location.search).toBe('');
      await waitFor(function () {
        expect(ultimaConsulta()).toStrictEqual({ pagina: 1 });
      });
      expect(efectivoSimulado).not.toHaveBeenCalled();
    });
  });

  describe('combinación con fechas', function () {
    it('aplica el repartidor junto con las fechas actuales', async function () {
      const { usuario, enrutador } = await abrir(
        '/cobros/cuadres?desde=2026-11-01&hasta=2026-11-30',
      );
      await screen.findByRole('listitem', { name: 'Cuadre #12' });

      await usuario.selectOptions(selector(), 'Carlos Repartidor');

      expect(new URLSearchParams(enrutador.state.location.search).get('desde')).toBe('2026-11-01');
      expect(new URLSearchParams(enrutador.state.location.search).get('hasta')).toBe('2026-11-30');
      expect(new URLSearchParams(enrutador.state.location.search).get('repartidorId')).toBe('4');
      await waitFor(function () {
        expect(ultimaConsulta()).toStrictEqual({
          repartidorId: 4,
          desde: '2026-11-01',
          hasta: '2026-11-30',
          pagina: 1,
        });
      });
    });

    it('cambiar una fecha conserva el repartidor elegido', async function () {
      await abrir('/cobros/cuadres?repartidorId=6');
      await screen.findByRole('listitem', { name: 'Cuadre #12' });

      const desde = within(seccion()).getByLabelText('Desde');
      await userEvent.setup().type(desde, '2026-11-05');

      await waitFor(function () {
        expect(ultimaConsulta()).toStrictEqual({
          repartidorId: 6,
          desde: '2026-11-05',
          pagina: 1,
        });
      });
      expect(selector()).toHaveValue('6');
    });

    it('con un rango invertido tampoco consulta aunque haya repartidor', async function () {
      await abrir('/cobros/cuadres?repartidorId=4&desde=2026-11-30&hasta=2026-11-01');

      expect(
        await within(seccion()).findByText(
          'La fecha desde no puede ser posterior a la fecha hasta',
        ),
      ).toBeInTheDocument();
      expect(cuadresSimulado).not.toHaveBeenCalled();
    });

    it('el vacío con filtros lo indica', async function () {
      cuadresSimulado.mockResolvedValue(pagina([]));
      await abrir('/cobros/cuadres?repartidorId=4');

      expect(await screen.findByText('No hay cuadres con estos filtros')).toBeInTheDocument();
    });
  });

  describe('paginación', function () {
    it('Cargar más conserva el repartidor', async function () {
      cuadresSimulado
        .mockResolvedValueOnce(pagina([9], { total: 2, totalPaginas: 2 }))
        .mockResolvedValueOnce(pagina([8], { total: 2, pagina: 2, totalPaginas: 2 }));
      const { usuario } = await abrir('/cobros/cuadres?repartidorId=4&desde=2026-11-01');
      await screen.findByRole('listitem', { name: 'Cuadre #9' });

      await usuario.click(within(seccion()).getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('listitem', { name: 'Cuadre #8' })).toBeInTheDocument();
      expect(ultimaConsulta()).toStrictEqual({ repartidorId: 4, desde: '2026-11-01', pagina: 2 });
      expect(idsVisibles()).toEqual(['Cuadre #9', 'Cuadre #8']);
    });

    it('cambiar de repartidor reinicia la paginación, también al volver a una combinación visitada', async function () {
      cuadresSimulado.mockImplementation(function (filtro) {
        if (filtro?.repartidorId === 6) {
          return Promise.resolve(pagina([60]));
        }
        return Promise.resolve(
          filtro?.pagina === 2
            ? pagina([2], { total: 2, pagina: 2, totalPaginas: 2 })
            : pagina([1], { total: 2, totalPaginas: 2 }),
        );
      });
      const { usuario } = await abrir();
      await screen.findByRole('listitem', { name: 'Cuadre #1' });
      await usuario.click(within(seccion()).getByRole('button', { name: 'Cargar más' }));
      await screen.findByRole('listitem', { name: 'Cuadre #2' });

      await usuario.selectOptions(selector(), 'Álvaro Mensajero');

      expect(await screen.findByRole('listitem', { name: 'Cuadre #60' })).toBeInTheDocument();
      expect(idsVisibles()).toEqual(['Cuadre #60']);

      await usuario.selectOptions(selector(), 'Todos');

      expect(await screen.findByRole('listitem', { name: 'Cuadre #1' })).toBeInTheDocument();
      expect(idsVisibles()).toEqual(['Cuadre #1']);
      expect(within(seccion()).getByRole('button', { name: 'Cargar más' })).toBeInTheDocument();
      expect(ultimaConsulta()).toStrictEqual({ pagina: 1 });
    });

    it('con un repartidor elegido, cambiar la fecha y volver también reinicia la paginación', async function () {
      cuadresSimulado.mockImplementation(function (filtro) {
        if (filtro?.desde) {
          return Promise.resolve(pagina([70]));
        }
        return Promise.resolve(
          filtro?.pagina === 2
            ? pagina([2], { total: 2, pagina: 2, totalPaginas: 2 })
            : pagina([1], { total: 2, totalPaginas: 2 }),
        );
      });
      const { usuario } = await abrir('/cobros/cuadres?repartidorId=4');
      await screen.findByRole('listitem', { name: 'Cuadre #1' });
      await usuario.click(within(seccion()).getByRole('button', { name: 'Cargar más' }));
      await screen.findByRole('listitem', { name: 'Cuadre #2' });
      const desde = within(seccion()).getByLabelText('Desde');

      fireEvent.change(desde, { target: { value: '2026-11-01' } });
      expect(await screen.findByRole('listitem', { name: 'Cuadre #70' })).toBeInTheDocument();
      fireEvent.change(desde, { target: { value: '' } });

      expect(await screen.findByRole('listitem', { name: 'Cuadre #1' })).toBeInTheDocument();
      expect(idsVisibles()).toEqual(['Cuadre #1']);
      expect(ultimaConsulta()).toStrictEqual({ repartidorId: 4, pagina: 1 });
    });
  });

  describe('error al cargar repartidores', function () {
    it('muestra el error con reintento y el historial se consulta igual sin ese filtro', async function () {
      const usuario = userEvent.setup();
      repartidoresSimulado
        .mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']))
        .mockResolvedValueOnce(REPARTIDORES);
      renderizarComo(SOLO_CUADRES, '/cobros/cuadres');

      const alerta = await within(seccion()).findByRole('alert');
      expect(alerta).toHaveTextContent(
        'No se pudieron cargar las personas responsables: Error del servidor',
      );
      expect(selector()).toHaveAccessibleDescription(
        'No se pudieron cargar las personas responsables: Error del servidor Reintentar',
      );
      expect(await screen.findByRole('listitem', { name: 'Cuadre #12' })).toBeInTheDocument();
      expect(cuadresSimulado.mock.calls[0][0]).toStrictEqual({ pagina: 1 });
      expect(opciones()).toEqual(['Todos']);
      expect(selector()).toBeEnabled();

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('option', { name: 'Carlos Repartidor' })).toBeInTheDocument();
      expect(within(seccion()).queryByRole('alert')).not.toBeInTheDocument();
      expect(repartidoresSimulado).toHaveBeenCalledTimes(2);
      expect(cuadresSimulado).toHaveBeenCalledTimes(1);
    });

    it('con el error y un repartidor en la URL se puede volver a Todos', async function () {
      const usuario = userEvent.setup();
      repartidoresSimulado.mockRejectedValue(new ErrorApi(500, ['Error del servidor']));
      const enrutador = renderizarComo(SOLO_CUADRES, '/cobros/cuadres?repartidorId=4');
      await within(seccion()).findByRole('alert');
      expect(selector()).toHaveValue('4');
      expect(opciones()).toEqual(['Todos', 'Persona #4']);

      await usuario.selectOptions(selector(), 'Todos');

      expect(enrutador.state.location.search).toBe('');
      await waitFor(function () {
        expect(ultimaConsulta()).toStrictEqual({ pagina: 1 });
      });
    });
  });
});
