import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PaginaDevoluciones as Pagina, ResumenDevolucion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import { listarDevoluciones } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import type { UsuarioDePrueba } from '../../pruebas/sesion';
import { buscarEstado, textoVisible } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarDevoluciones: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarDevoluciones);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};

function crearDevolucion(cambios: Partial<ResumenDevolucion> = {}): ResumenDevolucion {
  return {
    id: 31,
    fecha: '2026-11-03T15:00:00.000Z',
    estado: 'pendiente',
    cantidad: 1,
    motivo: 'Llegó con la tapa rota',
    montoCredito: 0,
    fotos: 2,
    pedido: { numero: 15, estado: 'entregado' },
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    linea: {
      varianteId: 10,
      codigo: 'P-007',
      nombre: 'Toalla de baño',
      variante: 'Azul',
      codigoVariante: 'T-AZ',
      cantidadPedida: 3,
      precioUnitario: 22000,
    },
    resolucion: null,
    ...cambios,
  };
}

function crearPagina(devoluciones: ResumenDevolucion[], cambios: Partial<Pagina> = {}): Pagina {
  return {
    devoluciones,
    total: devoluciones.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: devoluciones.length > 0 ? 1 : 0,
    ...cambios,
  };
}

const PENDIENTE = crearDevolucion();
const APROBADA = crearDevolucion({
  id: 27,
  estado: 'aprobada',
  montoCredito: 22000,
  fotos: 1,
  resolucion: {
    fecha: '2026-11-02T20:30:00.000Z',
    usuario: { id: 2, nombre: 'Encargada de prueba' },
  },
  linea: {
    varianteId: 11,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    variante: null,
    codigoVariante: null,
    cantidadPedida: 2,
    precioUnitario: 9900,
  },
});

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(id: number) {
  return screen.getByRole('listitem', { name: `Devolución #${id}` });
}

function grupo() {
  return screen.getByRole('group', { name: 'Filtrar por estado' });
}

function seleccionadas() {
  return within(grupo())
    .getAllByRole('button')
    .filter(function (boton) {
      return boton.getAttribute('aria-pressed') === 'true';
    })
    .map(function (boton) {
      return textoVisible(boton);
    });
}

function llamadas() {
  return listarSimulado.mock.calls.map(function (llamada) {
    return llamada[0];
  });
}

function paginado() {
  listarSimulado.mockImplementation(function (filtro) {
    return Promise.resolve(
      filtro.pagina === 2
        ? crearPagina([APROBADA], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 })
        : crearPagina([PENDIENTE], { total: 2, porPagina: 1, totalPaginas: 2 }),
    );
  });
}

describe('PaginaDevoluciones', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    listarSimulado.mockResolvedValue(crearPagina([PENDIENTE, APROBADA]));
  });

  it('muestra estado, fecha, pedido, cliente, producto, cantidades, motivo, crédito, fotos y resolución', async function () {
    renderizarComo(ENCARGADA, '/devoluciones');
    await screen.findByRole('list', { name: 'Devoluciones' });

    const pendiente = normalizar(tarjeta(31).textContent);
    expect(pendiente).toContain('Pendiente');
    expect(pendiente).toContain(normalizar(formatearFecha('2026-11-03T15:00:00.000Z')));
    expect(pendiente).toContain('Pedido #15');
    expect(pendiente).toContain('Tienda La Esquina');
    expect(pendiente).toContain('P-007 · T-AZ · Toalla de baño (Azul)');
    expect(pendiente).toContain('1 unidad de 3');
    expect(pendiente).toContain('Llegó con la tapa rota');
    expect(pendiente).toContain(normalizar(formatearPesos(0)));
    expect(pendiente).toContain('2 fotos');
    expect(pendiente).not.toMatch(/ por /);
    expect(within(tarjeta(31)).getByRole('link', { name: 'Pedido #15' })).toHaveAttribute(
      'href',
      '/pedidos/15',
    );

    const aprobada = normalizar(tarjeta(27).textContent);
    expect(aprobada).toContain('P-001 · Escoba plástica');
    expect(aprobada).not.toContain('(');
    expect(aprobada).toContain(normalizar(formatearPesos(22000)));
    expect(aprobada).toContain('1 foto');
    expect(aprobada).toContain(
      `Aprobada por Encargada de prueba el ${normalizar(formatearFechaHora('2026-11-02T20:30:00.000Z'))}`,
    );
    expect(screen.getByText('2 devoluciones')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /aprobar|rechazar/i })).not.toBeInTheDocument();
  });

  describe('filtro por estado', function () {
    it('ofrece Todas, Pendientes, Aprobadas y Rechazadas, con Todas activa por defecto', async function () {
      renderizarComo(ENCARGADA, '/devoluciones');
      await screen.findByRole('list', { name: 'Devoluciones' });

      expect(
        within(grupo())
          .getAllByRole('button')
          .map(function (boton) {
            return textoVisible(boton);
          }),
      ).toEqual(['Todas', 'Pendientes', 'Aprobadas', 'Rechazadas']);
      expect(seleccionadas()).toEqual(['Todas']);
      expect(llamadas()).toEqual([{ estado: undefined, pagina: 1 }]);
    });

    it('lee el estado de ?estado= y consulta con él', async function () {
      renderizarComo(ENCARGADA, '/devoluciones?estado=aprobada');
      await screen.findByRole('list', { name: 'Devoluciones' });

      expect(seleccionadas()).toEqual(['Aprobadas']);
      expect(llamadas()).toEqual([{ estado: 'aprobada', pagina: 1 }]);
    });

    it.each(['abierta', 'PENDIENTE', ''])(
      'un estado desconocido (%p) se trata como Todas',
      async function (valor) {
        renderizarComo(ENCARGADA, `/devoluciones?estado=${valor}`);
        await screen.findByRole('list', { name: 'Devoluciones' });

        expect(seleccionadas()).toEqual(['Todas']);
        expect(llamadas()).toEqual([{ estado: undefined, pagina: 1 }]);
      },
    );

    it('elegir un estado actualiza la URL y consulta su página 1; Todas quita el parámetro', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/devoluciones');
      await screen.findByRole('list', { name: 'Devoluciones' });

      await usuario.click(within(grupo()).getByRole('button', { name: 'Rechazadas' }));

      expect(enrutador.state.location.search).toBe('?estado=rechazada');
      expect(seleccionadas()).toEqual(['Rechazadas']);
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'rechazada', pagina: 1 });
      });

      await usuario.click(within(grupo()).getByRole('button', { name: 'Todas' }));

      expect(enrutador.state.location.search).toBe('');
      expect(seleccionadas()).toEqual(['Todas']);
    });

    it.each([
      ['', 'No hay devoluciones'],
      ['?estado=pendiente', 'No hay devoluciones pendientes'],
      ['?estado=aprobada', 'No hay devoluciones aprobadas'],
      ['?estado=rechazada', 'No hay devoluciones rechazadas'],
    ])('sin resultados en %p muestra "%s"', async function (busqueda, mensaje) {
      listarSimulado.mockResolvedValue(crearPagina([]));
      renderizarComo(ENCARGADA, `/devoluciones${busqueda}`);

      expect(await screen.findByText(mensaje)).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Devoluciones' })).not.toBeInTheDocument();
    });
  });

  describe('paginación', function () {
    it('muestra la carga y, si falla la primera página, el error con reintento', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      renderizarComo(ENCARGADA, '/devoluciones');

      expect(await buscarEstado()).toHaveTextContent('Cargando devoluciones…');
      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('Error del servidor');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Devoluciones' })).toBeInTheDocument();
    });

    it('"Cargar más" agrega la siguiente página conservando el estado', async function () {
      const usuario = userEvent.setup();
      paginado();
      renderizarComo(ENCARGADA, '/devoluciones?estado=aprobada');
      await screen.findByRole('listitem', { name: 'Devolución #31' });

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('listitem', { name: 'Devolución #27' })).toBeInTheDocument();
      expect(tarjeta(31)).toBeInTheDocument();
      expect(llamadas()).toEqual([
        { estado: 'aprobada', pagina: 1 },
        { estado: 'aprobada', pagina: 2 },
      ]);
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la siguiente página conserva las anteriores y permite reintentarla', async function () {
      const usuario = userEvent.setup();
      let fallar = true;
      listarSimulado.mockImplementation(function (filtro) {
        if (filtro.pagina === 2 && fallar) {
          return Promise.reject(new ErrorApi(503, ['Servicio no disponible']));
        }
        return Promise.resolve(
          filtro.pagina === 2
            ? crearPagina([APROBADA], { pagina: 2, total: 2, porPagina: 1, totalPaginas: 2 })
            : crearPagina([PENDIENTE], { total: 2, porPagina: 1, totalPaginas: 2 }),
        );
      });
      renderizarComo(ENCARGADA, '/devoluciones');
      await screen.findByRole('listitem', { name: 'Devolución #31' });

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('Servicio no disponible');
      expect(tarjeta(31)).toBeInTheDocument();

      fallar = false;
      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('listitem', { name: 'Devolución #27' })).toBeInTheDocument();
      expect(tarjeta(31)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('al cambiar el filtro reinicia en la página 1, también al volver a uno ya paginado', async function () {
      const usuario = userEvent.setup();
      paginado();
      renderizarComo(ENCARGADA, '/devoluciones');
      await screen.findByRole('listitem', { name: 'Devolución #31' });
      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await screen.findByRole('listitem', { name: 'Devolución #27' });

      await usuario.click(within(grupo()).getByRole('button', { name: 'Pendientes' }));
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'pendiente', pagina: 1 });
      });
      await waitFor(function () {
        expect(screen.queryByRole('listitem', { name: 'Devolución #27' })).not.toBeInTheDocument();
      });
      listarSimulado.mockClear();

      await usuario.click(within(grupo()).getByRole('button', { name: 'Todas' }));

      await waitFor(function () {
        expect(listarSimulado).toHaveBeenCalledWith({ estado: undefined, pagina: 1 });
      });
      await screen.findByRole('listitem', { name: 'Devolución #31' });
      expect(llamadas()).toEqual([{ estado: undefined, pagina: 1 }]);
      expect(screen.queryByRole('listitem', { name: 'Devolución #27' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cargar más' })).toBeInTheDocument();
    });
  });
});
