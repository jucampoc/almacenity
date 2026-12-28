import type { PaginaFacturas as Pagina, ResumenFacturaListado } from '@almacenity/tipos';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { buscarClientesFacturas, listarFacturas, obtenerClienteFactura } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { consultarEstado, obtenerEstado, textoVisible } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarFacturas: vi.fn(),
    buscarClientesFacturas: vi.fn(),
    obtenerClienteFactura: vi.fn(),
  };
});

const listarSimulado = vi.mocked(listarFacturas);
const buscarSimulado = vi.mocked(buscarClientesFacturas);
const obtenerClienteSimulado = vi.mocked(obtenerClienteFactura);
const ENCARGADA = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' as const };

function crearFactura(cambios: Partial<ResumenFacturaListado> = {}): ResumenFacturaListado {
  return {
    numero: 8,
    fecha: '2026-11-01T15:00:00.000Z',
    formaPago: 'financiado',
    plazoDias: 30,
    fechaVencimiento: '2026-12-01T15:00:00.000Z',
    total: 61800,
    saldo: 50000,
    estado: 'pendiente',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    pedido: { numero: 15 },
    ...cambios,
  };
}

function crearPagina(facturas: ResumenFacturaListado[], cambios: Partial<Pagina> = {}): Pagina {
  return {
    facturas,
    total: facturas.length,
    pagina: 1,
    porPagina: 20,
    totalPaginas: 1,
    ...cambios,
  };
}

function normalizar(texto: string | null): string {
  return (texto ?? '').replace(/\s/g, ' ');
}

function tarjeta(numero: number) {
  return screen.findByRole('listitem', { name: `Factura #${numero}` });
}

describe('PaginaFacturas', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    buscarSimulado.mockReset();
    obtenerClienteSimulado.mockReset();
    buscarSimulado.mockResolvedValue([]);
  });

  it('muestra número, fecha, vencimiento, cliente, pedido, estado, total y saldo', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    const factura = await tarjeta(8);
    expect(document.title).toBe('Facturas · Almacenity');
    expect(screen.getByRole('heading', { level: 1, name: 'Facturas' })).toBeInTheDocument();
    expect(screen.getByText('1 factura')).toBeInTheDocument();
    expect(listarSimulado).toHaveBeenCalledWith({ pagina: 1 });
    const texto = normalizar(factura.textContent);
    expect(texto).toContain('Factura #8');
    expect(texto).toContain('Tienda La Esquina');
    expect(texto).toContain('Pedido #15');
    expect(texto).toContain(`Fecha${normalizar(formatearFecha('2026-11-01T15:00:00.000Z'))}`);
    expect(texto).toContain(`Vencimiento${normalizar(formatearFecha('2026-12-01T15:00:00.000Z'))}`);
    expect(texto).toContain(`Total${normalizar(formatearPesos(61800))}`);
    expect(texto).toContain(`Saldo${normalizar(formatearPesos(50000))}`);
    expect(within(factura).getByText('Pendiente')).toBeInTheDocument();
  });

  it('una factura sin vencimiento indica que no aplica', async function () {
    listarSimulado.mockResolvedValue(
      crearPagina([crearFactura({ fechaVencimiento: null, plazoDias: null })]),
    );

    renderizarComo(ENCARGADA, '/facturas');

    expect(normalizar((await tarjeta(8)).textContent)).toContain('VencimientoNo aplica');
  });

  it.each([
    ['pendiente', 'Pendiente'],
    ['pagada', 'Pagada'],
    ['anulada', 'Anulada'],
  ] as const)('muestra el estado %s como %s', async function (estado, etiqueta) {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura({ estado })]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(within(await tarjeta(8)).getByText(etiqueta)).toBeInTheDocument();
  });

  it('no ofrece acciones sobre la factura', async function () {
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    const factura = await tarjeta(8);
    expect(within(factura).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('muestra el estado de carga mientras consulta', function () {
    listarSimulado.mockReturnValue(
      new Promise(function () {
        return undefined;
      }),
    );

    renderizarComo(ENCARGADA, '/facturas');

    expect(obtenerEstado()).toHaveTextContent('Cargando facturas…');
  });

  it('muestra la lista vacía', async function () {
    listarSimulado.mockResolvedValue(crearPagina([]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(await screen.findByText('No hay facturas pendientes ni pagadas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('muestra el error y Reintentar vuelve a consultar', async function () {
    const usuario = userEvent.setup();
    listarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la consulta']));
    listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

    renderizarComo(ENCARGADA, '/facturas');

    expect(await screen.findByRole('alert')).toHaveTextContent('Falló la consulta');
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await tarjeta(8)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('paginación', function () {
    const PRIMERA = crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 });
    const SEGUNDA = crearPagina([crearFactura({ numero: 8 })], {
      total: 2,
      pagina: 2,
      totalPaginas: 2,
    });

    it('Cargar más agrega la página siguiente y desaparece al llegar al final', async function () {
      const usuario = userEvent.setup();
      listarSimulado.mockResolvedValueOnce(PRIMERA).mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);
      expect(screen.getByText('2 facturas')).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
      expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    });

    it('si falla la página siguiente conserva la lista y reintenta solo esa página', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(PRIMERA)
        .mockRejectedValueOnce(new ErrorApi(500, ['Falló la página']))
        .mockResolvedValueOnce(SEGUNDA);
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Falló la página');
      expect(screen.getByRole('listitem', { name: 'Factura #9' })).toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 2 });
    });
  });

  describe('filtro por estado', function () {
    function grupo() {
      return screen.getByRole('group', { name: 'Filtrar por estado' });
    }

    function opcion(nombre: string) {
      return within(grupo()).getByRole('button', { name: nombre });
    }

    function responderPorEstado() {
      listarSimulado.mockImplementation(function (filtro) {
        const numero = { pendiente: 1, pagada: 2, anulada: 3 }[filtro.estado ?? 'pendiente'];
        return Promise.resolve(
          crearPagina([crearFactura({ numero, estado: filtro.estado ?? 'pendiente' })]),
        );
      });
    }

    it('por defecto Todas está activa y omite el estado', async function () {
      responderPorEstado();

      renderizarComo(ENCARGADA, '/facturas');

      await tarjeta(1);
      expect(
        within(grupo())
          .getAllByRole('button')
          .map(function (boton) {
            return textoVisible(boton);
          }),
      ).toEqual(['Todas', 'Pendientes', 'Pagadas', 'Anuladas']);
      expect(opcion('Todas')).toHaveAttribute('aria-pressed', 'true');
      expect(listarSimulado.mock.calls[0][0].estado).toBeUndefined();
    });

    it.each([
      ['Pendientes', 'pendiente', 1],
      ['Pagadas', 'pagada', 2],
      ['Anuladas', 'anulada', 3],
    ] as const)(
      '%s consulta el estado %s y lo refleja en la URL',
      async function (nombre, estado, numero) {
        const usuario = userEvent.setup();
        listarSimulado.mockResolvedValueOnce(crearPagina([crearFactura({ numero: 99 })]));
        const enrutador = renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(99);
        responderPorEstado();

        await usuario.click(opcion(nombre));

        expect(await tarjeta(numero)).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenLastCalledWith({ estado, pagina: 1 });
        expect(opcion(nombre)).toHaveAttribute('aria-pressed', 'true');
        expect(opcion('Todas')).toHaveAttribute('aria-pressed', 'false');
        expect(enrutador.state.location.search).toBe(`?estado=${estado}`);
      },
    );

    it('volver a Todas omite el estado y limpia la URL', async function () {
      const usuario = userEvent.setup();
      responderPorEstado();
      const enrutador = renderizarComo(ENCARGADA, '/facturas?estado=anulada');
      await tarjeta(3);

      await usuario.click(opcion('Todas'));

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('');
      });
      expect(opcion('Todas')).toHaveAttribute('aria-pressed', 'true');
      await tarjeta(1);
    });

    it('abre con el estado de la URL', async function () {
      responderPorEstado();

      renderizarComo(ENCARGADA, '/facturas?estado=pagada');

      await tarjeta(2);
      expect(listarSimulado).toHaveBeenCalledWith({ estado: 'pagada', pagina: 1 });
      expect(opcion('Pagadas')).toHaveAttribute('aria-pressed', 'true');
    });

    it('un estado desconocido en la URL se trata como Todas', async function () {
      responderPorEstado();

      renderizarComo(ENCARGADA, '/facturas?estado=otro');

      await tarjeta(1);
      expect(listarSimulado.mock.calls[0][0].estado).toBeUndefined();
      expect(opcion('Todas')).toHaveAttribute('aria-pressed', 'true');
    });

    it.each([
      ['pendiente', 'No hay facturas pendientes'],
      ['pagada', 'No hay facturas pagadas'],
      ['anulada', 'No hay facturas anuladas'],
    ])('con estado %s y sin resultados muestra su mensaje', async function (estado, mensaje) {
      listarSimulado.mockResolvedValue(crearPagina([]));

      renderizarComo(ENCARGADA, `/facturas?estado=${estado}`);

      expect(await screen.findByText(mensaje)).toBeInTheDocument();
    });

    it('al cambiar el filtro reinicia la paginación', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 }),
        )
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 8 })], { total: 2, pagina: 2, totalPaginas: 2 }),
        );
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);
      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await tarjeta(8);
      listarSimulado.mockResolvedValue(
        crearPagina([crearFactura({ numero: 5, estado: 'pagada' })], { total: 3, totalPaginas: 2 }),
      );

      await usuario.click(opcion('Pagadas'));

      expect(await tarjeta(5)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'pagada', pagina: 1 });
      expect(screen.queryByRole('listitem', { name: 'Factura #9' })).not.toBeInTheDocument();
      expect(screen.queryByRole('listitem', { name: 'Factura #8' })).not.toBeInTheDocument();
      expect(screen.getByText('3 facturas')).toBeInTheDocument();
    });

    it('mantiene el filtro al cargar más páginas', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 7, estado: 'anulada' })], {
            total: 2,
            totalPaginas: 2,
          }),
        )
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 6, estado: 'anulada' })], {
            total: 2,
            pagina: 2,
            totalPaginas: 2,
          }),
        );
      renderizarComo(ENCARGADA, '/facturas?estado=anulada');
      await tarjeta(7);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(6)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'anulada', pagina: 2 });
      expect(opcion('Anuladas')).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('filtro por fechas', function () {
    function desde() {
      return screen.getByLabelText('Desde');
    }

    function hasta() {
      return screen.getByLabelText('Hasta');
    }

    function cambiarFecha(campo: HTMLElement, valor: string) {
      fireEvent.change(campo, { target: { value: valor } });
    }

    function responderCon(numero: number, cambios: Partial<Pagina> = {}) {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura({ numero })], cambios));
    }

    it('sin fechas no las envía y los campos quedan vacíos', async function () {
      responderCon(8);

      renderizarComo(ENCARGADA, '/facturas');

      await tarjeta(8);
      const filtro = listarSimulado.mock.calls[0][0];
      expect(filtro.desde).toBeUndefined();
      expect(filtro.hasta).toBeUndefined();
      expect(desde()).toHaveValue('');
      expect(hasta()).toHaveValue('');
    });

    it('abre con las fechas de la URL y las consulta', async function () {
      responderCon(8);

      renderizarComo(ENCARGADA, '/facturas?desde=2026-10-01&hasta=2026-10-31');

      await tarjeta(8);
      expect(listarSimulado).toHaveBeenCalledWith({
        desde: '2026-10-01',
        hasta: '2026-10-31',
        pagina: 1,
      });
      expect(desde()).toHaveValue('2026-10-01');
      expect(hasta()).toHaveValue('2026-10-31');
    });

    it.each(['ayer', '01-10-2026', '2026-02-30'])(
      'ignora la fecha inválida %s de la URL',
      async function (valor) {
        responderCon(8);

        renderizarComo(ENCARGADA, `/facturas?desde=${valor}`);

        await tarjeta(8);
        expect(listarSimulado.mock.calls[0][0].desde).toBeUndefined();
        expect(desde()).toHaveValue('');
      },
    );

    it('cambiar Desde y Hasta actualiza la URL y la consulta', async function () {
      responderCon(8);
      const enrutador = renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(8);

      cambiarFecha(desde(), '2026-10-01');

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('?desde=2026-10-01');
      });
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ desde: '2026-10-01', pagina: 1 });
      });

      cambiarFecha(hasta(), '2026-10-31');

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('?desde=2026-10-01&hasta=2026-10-31');
      });
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({
          desde: '2026-10-01',
          hasta: '2026-10-31',
          pagina: 1,
        });
      });
    });

    it('borrar una fecha la quita de la URL y de la consulta', async function () {
      responderCon(8);
      const enrutador = renderizarComo(ENCARGADA, '/facturas?desde=2026-10-01&hasta=2026-10-31');
      await tarjeta(8);

      cambiarFecha(desde(), '');

      await waitFor(function () {
        expect(enrutador.state.location.search).toBe('?hasta=2026-10-31');
      });
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ hasta: '2026-10-31', pagina: 1 });
      });
    });

    it('cambiar el estado conserva las fechas en la URL y en la consulta', async function () {
      const usuario = userEvent.setup();
      responderCon(8);
      const enrutador = renderizarComo(ENCARGADA, '/facturas?desde=2026-10-01');
      await tarjeta(8);

      await usuario.click(screen.getByRole('button', { name: 'Pagadas' }));

      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({
          estado: 'pagada',
          desde: '2026-10-01',
          pagina: 1,
        });
      });
      expect(enrutador.state.location.search).toBe('?desde=2026-10-01&estado=pagada');
    });

    it('al cambiar una fecha reinicia la paginación', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 }),
        )
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 8 })], { total: 2, pagina: 2, totalPaginas: 2 }),
        );
      renderizarComo(ENCARGADA, '/facturas');
      await tarjeta(9);
      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
      await tarjeta(8);
      responderCon(5);

      cambiarFecha(hasta(), '2026-10-31');

      expect(await tarjeta(5)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledTimes(3);
      expect(listarSimulado).toHaveBeenLastCalledWith({ hasta: '2026-10-31', pagina: 1 });
      expect(screen.queryByRole('listitem', { name: 'Factura #9' })).not.toBeInTheDocument();
      expect(screen.queryByRole('listitem', { name: 'Factura #8' })).not.toBeInTheDocument();
    });

    it('Cargar más conserva las fechas y el estado', async function () {
      const usuario = userEvent.setup();
      listarSimulado
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 7, estado: 'pagada' })], {
            total: 2,
            totalPaginas: 2,
          }),
        )
        .mockResolvedValueOnce(
          crearPagina([crearFactura({ numero: 6, estado: 'pagada' })], {
            total: 2,
            pagina: 2,
            totalPaginas: 2,
          }),
        );
      const enrutador = renderizarComo(
        ENCARGADA,
        '/facturas?estado=pagada&desde=2026-10-01&hasta=2026-10-31',
      );
      await tarjeta(7);

      await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

      expect(await tarjeta(6)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenLastCalledWith({
        estado: 'pagada',
        desde: '2026-10-01',
        hasta: '2026-10-31',
        pagina: 2,
      });
      expect(enrutador.state.location.search).toBe(
        '?estado=pagada&desde=2026-10-01&hasta=2026-10-31',
      );
    });

    it('sin resultados en el rango lo indica', async function () {
      listarSimulado.mockResolvedValue(crearPagina([]));

      renderizarComo(ENCARGADA, '/facturas?estado=pagada&desde=2026-10-01');

      expect(
        await screen.findByText('No hay facturas pagadas en estas fechas'),
      ).toBeInTheDocument();
    });

    it('un rango invertido avisa junto a los campos y no consulta', async function () {
      responderCon(8);

      renderizarComo(ENCARGADA, '/facturas?desde=2026-10-31&hasta=2026-10-01');

      expect(
        await screen.findByText('La fecha desde no puede ser posterior a la fecha hasta'),
      ).toBeInTheDocument();
      expect(desde()).toHaveAttribute('aria-invalid', 'true');
      expect(listarSimulado).not.toHaveBeenCalled();
      expect(consultarEstado()).not.toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Facturas' })).not.toBeInTheDocument();
    });

    it('al corregir un rango invertido vuelve a consultar', async function () {
      responderCon(8);
      renderizarComo(ENCARGADA, '/facturas?desde=2026-10-31&hasta=2026-10-01');
      await screen.findByText('La fecha desde no puede ser posterior a la fecha hasta');

      cambiarFecha(desde(), '2026-09-01');

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(listarSimulado).toHaveBeenCalledWith({
        desde: '2026-09-01',
        hasta: '2026-10-01',
        pagina: 1,
      });
    });
  });

  describe('filtro por cliente', function () {
    const ESQUINA = { id: 4, nombre: 'Distribuciones Norte' };
    const CENTRO = { id: 6, nombre: 'Miscelánea El Centro' };

    function responderCon(numero: number, cambios: Partial<Pagina> = {}) {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura({ numero })], cambios));
    }

    function campo() {
      return screen.getByRole('textbox', { name: 'Cliente' });
    }

    async function buscarYElegir(usuario: ReturnType<typeof userEvent.setup>, texto: string) {
      await usuario.type(campo(), texto);
      await usuario.click(await screen.findByRole('button', { name: ESQUINA.nombre }));
    }

    describe('búsqueda y selección', function () {
      it('busca por el texto escrito y muestra solo los nombres', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        buscarSimulado.mockResolvedValue([ESQUINA, CENTRO]);
        renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(8);

        await usuario.type(campo(), ' tienda ');

        const lista = await screen.findByRole('list', { name: 'Clientes encontrados' });
        expect(buscarSimulado).toHaveBeenLastCalledWith({ busqueda: 'tienda' });
        expect(
          within(lista)
            .getAllByRole('button')
            .map(function (boton) {
              return textoVisible(boton);
            }),
        ).toEqual([ESQUINA.nombre, CENTRO.nombre]);
      });

      it('sin texto no busca', async function () {
        responderCon(8);

        renderizarComo(ENCARGADA, '/facturas');

        await tarjeta(8);
        expect(buscarSimulado).not.toHaveBeenCalled();
      });

      it('indica cuando ningún cliente coincide', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(8);

        await usuario.type(campo(), 'zzz');

        expect(await screen.findByText('Ningún cliente coincide')).toBeInTheDocument();
      });

      it('si falla la búsqueda muestra el error y permite reintentar', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        buscarSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló la búsqueda']));
        buscarSimulado.mockResolvedValue([ESQUINA]);
        renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(8);
        await usuario.type(campo(), 'tienda');

        expect(await screen.findByRole('alert')).toHaveTextContent('Falló la búsqueda');
        await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

        expect(await screen.findByRole('button', { name: ESQUINA.nombre })).toBeInTheDocument();
      });

      it('al elegir guarda clienteId en la URL, filtra y muestra el nombre sin volver a pedirlo', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        buscarSimulado.mockResolvedValue([ESQUINA]);
        const enrutador = renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(8);

        await buscarYElegir(usuario, 'tienda');

        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({ clienteId: 4, pagina: 1 });
        });
        expect(enrutador.state.location.search).toBe('?clienteId=4');
        expect(await screen.findByText(ESQUINA.nombre)).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: 'Cliente' })).not.toBeInTheDocument();
        expect(obtenerClienteSimulado).not.toHaveBeenCalled();
      });

      it('al elegir reinicia la paginación', async function () {
        const usuario = userEvent.setup();
        listarSimulado
          .mockResolvedValueOnce(
            crearPagina([crearFactura({ numero: 9 })], { total: 2, totalPaginas: 2 }),
          )
          .mockResolvedValueOnce(
            crearPagina([crearFactura({ numero: 8 })], { total: 2, pagina: 2, totalPaginas: 2 }),
          );
        buscarSimulado.mockResolvedValue([ESQUINA]);
        renderizarComo(ENCARGADA, '/facturas');
        await tarjeta(9);
        await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));
        await tarjeta(8);
        responderCon(5);

        await buscarYElegir(usuario, 'tienda');

        expect(await tarjeta(5)).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenLastCalledWith({ clienteId: 4, pagina: 1 });
        expect(screen.queryByRole('listitem', { name: 'Factura #9' })).not.toBeInTheDocument();
        expect(screen.queryByRole('listitem', { name: 'Factura #8' })).not.toBeInTheDocument();
      });
    });

    describe('restauración desde la URL', function () {
      it('resuelve el nombre desde el id y filtra', async function () {
        responderCon(8);
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);

        renderizarComo(ENCARGADA, '/facturas?clienteId=4');

        expect(await screen.findByText(ESQUINA.nombre)).toBeInTheDocument();
        expect(obtenerClienteSimulado).toHaveBeenCalledWith(4);
        expect(listarSimulado).toHaveBeenCalledWith({ clienteId: 4, pagina: 1 });
      });

      it('mientras resuelve el nombre lo indica', async function () {
        responderCon(8);
        obtenerClienteSimulado.mockReturnValue(
          new Promise(function () {
            return undefined;
          }),
        );

        renderizarComo(ENCARGADA, '/facturas?clienteId=4');

        expect(await screen.findByText('Cargando cliente…')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();
      });

      it.each(['abc', '0', '-1', '1.5', '2147483648'])(
        'ignora el clienteId inválido %s',
        async function (valor) {
          responderCon(8);

          renderizarComo(ENCARGADA, `/facturas?clienteId=${valor}`);

          await tarjeta(8);
          expect(listarSimulado.mock.calls[0][0].clienteId).toBeUndefined();
          expect(obtenerClienteSimulado).not.toHaveBeenCalled();
          expect(campo()).toBeInTheDocument();
        },
      );

      it('un cliente que no existe se quita de la URL y deja de filtrar', async function () {
        responderCon(8);
        obtenerClienteSimulado.mockRejectedValue(new ErrorApi(404, ['El cliente no existe']));
        const enrutador = renderizarComo(ENCARGADA, '/facturas?clienteId=99&estado=pagada');

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('?estado=pagada');
        });
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'pagada', pagina: 1 });
        });
        expect(campo()).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      });

      it('si falla el nombre conserva el filtro y permite reintentar o quitar', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        obtenerClienteSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Falló']));
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);
        const enrutador = renderizarComo(ENCARGADA, '/facturas?clienteId=4');

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'No se pudo cargar el nombre del cliente',
        );
        expect(enrutador.state.location.search).toBe('?clienteId=4');
        expect(screen.getByRole('button', { name: 'Quitar cliente' })).toBeInTheDocument();

        await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

        expect(await screen.findByText(ESQUINA.nombre)).toBeInTheDocument();
      });
    });

    describe('limpieza', function () {
      it('Quitar cliente limpia la URL, deja de filtrar y vuelve al buscador', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);
        const enrutador = renderizarComo(ENCARGADA, '/facturas?clienteId=4');
        await screen.findByText(ESQUINA.nombre);

        await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('');
        });
        expect(campo()).toHaveValue('');
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({ pagina: 1 });
        });
        expect(listarSimulado.mock.lastCall?.[0].clienteId).toBeUndefined();
      });

      it('quitar el cliente conserva el estado y las fechas', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);
        const enrutador = renderizarComo(
          ENCARGADA,
          '/facturas?clienteId=4&estado=anulada&desde=2026-10-01',
        );
        await screen.findByText(ESQUINA.nombre);

        await usuario.click(screen.getByRole('button', { name: 'Quitar cliente' }));

        await waitFor(function () {
          expect(enrutador.state.location.search).toBe('?estado=anulada&desde=2026-10-01');
        });
        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({
            estado: 'anulada',
            desde: '2026-10-01',
            pagina: 1,
          });
        });
      });
    });

    describe('combinación con los demás filtros', function () {
      it('elegir un cliente conserva el estado y las fechas', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        buscarSimulado.mockResolvedValue([ESQUINA]);
        const enrutador = renderizarComo(
          ENCARGADA,
          '/facturas?estado=pagada&desde=2026-10-01&hasta=2026-10-31',
        );
        await tarjeta(8);

        await buscarYElegir(usuario, 'tienda');

        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({
            estado: 'pagada',
            clienteId: 4,
            desde: '2026-10-01',
            hasta: '2026-10-31',
            pagina: 1,
          });
        });
        expect(enrutador.state.location.search).toBe(
          '?estado=pagada&desde=2026-10-01&hasta=2026-10-31&clienteId=4',
        );
      });

      it('cambiar el estado conserva el cliente', async function () {
        const usuario = userEvent.setup();
        responderCon(8);
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);
        renderizarComo(ENCARGADA, '/facturas?clienteId=4');
        await tarjeta(8);

        await usuario.click(screen.getByRole('button', { name: 'Anuladas' }));

        await waitFor(function () {
          expect(listarSimulado).toHaveBeenLastCalledWith({
            estado: 'anulada',
            clienteId: 4,
            pagina: 1,
          });
        });
      });

      it('Cargar más conserva cliente, estado y fechas', async function () {
        const usuario = userEvent.setup();
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);
        listarSimulado
          .mockResolvedValueOnce(
            crearPagina([crearFactura({ numero: 7 })], { total: 2, totalPaginas: 2 }),
          )
          .mockResolvedValueOnce(
            crearPagina([crearFactura({ numero: 6 })], { total: 2, pagina: 2, totalPaginas: 2 }),
          );
        renderizarComo(
          ENCARGADA,
          '/facturas?clienteId=4&estado=pagada&desde=2026-10-01&hasta=2026-10-31',
        );
        await tarjeta(7);

        await usuario.click(screen.getByRole('button', { name: 'Cargar más' }));

        expect(await tarjeta(6)).toBeInTheDocument();
        expect(listarSimulado).toHaveBeenLastCalledWith({
          estado: 'pagada',
          clienteId: 4,
          desde: '2026-10-01',
          hasta: '2026-10-31',
          pagina: 2,
        });
      });

      it('sin resultados indica el cliente y las fechas', async function () {
        listarSimulado.mockResolvedValue(crearPagina([]));
        obtenerClienteSimulado.mockResolvedValue(ESQUINA);

        renderizarComo(ENCARGADA, '/facturas?clienteId=4&estado=pagada&desde=2026-10-01');

        expect(
          await screen.findByText('No hay facturas pagadas de este cliente en estas fechas'),
        ).toBeInTheDocument();
      });
    });
  });

  describe('ruta', function () {
    it.each([
      ['la encargada', ENCARGADA],
      ['el dueño', { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' as const }],
      [
        'un empacador con facturas.ver concedido',
        {
          id: 3,
          nombre: 'Empacador',
          rolPredeterminado: 'empacador' as const,
          permisos: ['facturas.ver' as const],
        },
      ],
    ])('%s abre la página', async function (_caso, usuario) {
      listarSimulado.mockResolvedValue(crearPagina([crearFactura()]));

      const enrutador = renderizarComo(usuario, '/facturas');

      expect(await tarjeta(8)).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/facturas');
    });

    it.each([
      ['el empacador', { id: 3, nombre: 'Empacador', rolPredeterminado: 'empacador' as const }],
      [
        'el distribuidor',
        { id: 4, nombre: 'Distribuidor', rolPredeterminado: 'distribuidor' as const },
      ],
      ['el cliente', { id: 5, nombre: 'Cliente', rolPredeterminado: 'cliente' as const }],
      [
        'el desarrollador',
        { id: 7, nombre: 'Desarrollador', rolPredeterminado: 'desarrollador' as const },
      ],
      [
        'quien solo tiene facturas.emitir',
        {
          id: 6,
          nombre: 'Usuario',
          rolPredeterminado: 'empacador' as const,
          permisos: ['facturas.emitir' as const],
        },
      ],
    ])('%s termina en /sin-permiso sin consultar', async function (_caso, usuario) {
      const enrutador = renderizarComo(usuario, '/facturas');

      await waitFor(function () {
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
      });
      expect(listarSimulado).not.toHaveBeenCalled();
    });
  });
});
