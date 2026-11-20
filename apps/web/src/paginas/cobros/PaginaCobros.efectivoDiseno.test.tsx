import type {
  CuadreRegistrado,
  EfectivoPendienteRepartidor,
  UsuarioSesion,
} from '@almacenity/tipos';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  listarEfectivoEnRevision,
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
  };
});

const efectivo = vi.mocked(obtenerEfectivoPendiente);
const registrar = vi.mocked(registrarCuadre);

const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Laura Gómez', rol: 'encargada' };
const DISTRIBUIDOR: UsuarioSesion = { id: 4, nombre: 'Carlos Pérez', rol: 'distribuidor' };

function grupo(id: number, nombre: string, cantidad: number): EfectivoPendienteRepartidor {
  const pagos = Array.from({ length: cantidad }, function (_valor, indice) {
    return {
      id: id * 100 + indice,
      monto: 1000,
      fecha: '2026-11-18T14:00:00.000Z',
      factura: { numero: id * 100 + indice },
      pedido: { numero: id * 1000 + indice },
      cliente: { nombre: 'Tienda La Esquina' },
    };
  });
  return {
    repartidor: { id, nombre },
    montoEsperado: cantidad * 1000,
    cantidadPagos: cantidad,
    pagos,
  };
}

const CON_MUCHOS = grupo(4, 'Carlos Pérez', 5);
const CON_POCOS = grupo(2, 'Laura Gómez', 2);

function lista() {
  return screen.getByRole('list', { name: 'Efectivo pendiente por persona responsable' });
}

function tarjeta(nombre: string) {
  return screen.findByRole('listitem', { name: `Efectivo de ${nombre}` });
}

function pagosVisibles(nombre: string) {
  return within(screen.getByRole('list', { name: `Pagos en efectivo de ${nombre}` })).getAllByRole(
    'listitem',
  );
}

describe('PaginaCobros: diseño de efectivo pendiente', function () {
  beforeEach(function () {
    efectivo.mockReset();
    efectivo.mockResolvedValue({ repartidores: [CON_MUCHOS, CON_POCOS] });
    vi.mocked(listarEfectivoEnRevision).mockReset();
    vi.mocked(listarEfectivoEnRevision).mockResolvedValue({ pagos: [] });
    registrar.mockReset();
  });

  it('marca Efectivo pendiente de cuadre como vista activa del submenú', async function () {
    renderizarComo(ENCARGADA, '/cobros/efectivo');
    await tarjeta('Carlos Pérez');

    const submenu = screen.getByRole('navigation', { name: 'Secciones de cobros' });
    expect(
      within(submenu).getByRole('link', { name: 'Efectivo pendiente de cuadre' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(submenu).getAllByRole('link', { current: 'page' })).toHaveLength(1);
  });

  it('sin cuadres.registrar termina en /sin-permiso sin consultar el efectivo', async function () {
    const enrutador = renderizarComo(DISTRIBUIDOR, '/cobros/efectivo');

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/sin-permiso');
    });
    expect(efectivo).not.toHaveBeenCalled();
  });

  describe('estructura responsive', function () {
    it('reparte las tarjetas en columnas automáticas según el ancho, sin estirarlas entre sí', async function () {
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      await tarjeta('Carlos Pérez');

      expect(screen.getByRole('region', { name: 'Efectivo pendiente de cuadre' })).toHaveClass(
        '@container',
        'min-w-0',
      );
      expect(lista()).toHaveClass(
        'grid',
        'grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]',
        'items-start',
      );
      expect(lista().className).not.toMatch(/(^|\s)(@\w+:)?grid-cols-[23]\b/);
    });

    it('cada tarjeta adapta su interior: resumen y acción a un lado y pagos al otro cuando hay espacio', async function () {
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      const carlos = await tarjeta('Carlos Pérez');

      expect(carlos).toHaveClass('@container/grupo', 'min-w-0');
      const interior = carlos.firstElementChild as HTMLElement;
      expect(interior).toHaveClass(
        'grid',
        '@2xl/grupo:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]',
      );
      const [resumen, pagos, accion] = Array.from(interior.children) as HTMLElement[];
      expect(within(resumen).getByRole('heading', { name: 'Carlos Pérez' })).toBeInTheDocument();
      expect(resumen).toHaveTextContent('Persona responsable');
      expect(resumen).toHaveTextContent('Monto esperado');
      expect(resumen).toHaveTextContent('5 pagos');
      expect(resumen).toHaveClass('@2xl/grupo:col-start-1');
      expect(pagos).toHaveClass('@2xl/grupo:col-start-2', '@2xl/grupo:row-span-2');
      expect(
        within(pagos).getByRole('list', { name: 'Pagos en efectivo de Carlos Pérez' }),
      ).toHaveClass('grid', '@xl/pagos:grid-cols-2', '@4xl/pagos:grid-cols-3');
      expect(accion).toHaveClass('@2xl/grupo:col-start-1', '@2xl/grupo:row-start-2');
      expect(
        within(accion).getByRole('button', { name: 'Registrar cuadre de Carlos Pérez' }),
      ).toBeInTheDocument();
    });

    it('no usa alturas fijas ni recortes dentro de la lista', async function () {
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      await tarjeta('Carlos Pérez');

      const clases = [lista(), ...Array.from(lista().querySelectorAll('*'))].flatMap(
        function (elemento) {
          return Array.from(elemento.classList);
        },
      );
      expect(
        clases.filter(function (clase) {
          return /(^|:)(h|max-h)-(?!full)/.test(clase) || /overflow-(hidden|y-)/.test(clase);
        }),
      ).toEqual([]);
    });
  });

  describe('pagos del grupo', function () {
    it('con muchos pagos muestra los primeros y permite ver todos y volver a plegarlos', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      const carlos = await tarjeta('Carlos Pérez');
      expect(pagosVisibles('Carlos Pérez')).toHaveLength(3);
      const alternar = within(carlos).getByRole('button', { name: 'Ver los 5 pagos' });
      expect(alternar).toHaveAttribute('aria-expanded', 'false');
      expect(alternar).toHaveAttribute('aria-controls', 'pagos-efectivo-4');
      expect(alternar).toHaveClass('min-h-12');

      await usuario.click(alternar);

      expect(pagosVisibles('Carlos Pérez')).toHaveLength(5);
      expect(within(carlos).getByRole('button', { name: 'Mostrar menos pagos' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );

      await usuario.click(within(carlos).getByRole('button', { name: 'Mostrar menos pagos' }));

      expect(pagosVisibles('Carlos Pérez')).toHaveLength(3);
    });

    it('con pocos pagos los muestra todos sin control para plegarlos', async function () {
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      const laura = await tarjeta('Laura Gómez');

      expect(pagosVisibles('Laura Gómez')).toHaveLength(2);
      expect(within(laura).queryByRole('button', { name: /pagos/ })).not.toBeInTheDocument();
    });
  });

  describe('registro del cuadre', function () {
    it('el formulario está cerrado hasta pedirlo y se abre solo en su grupo', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      const carlos = await tarjeta('Carlos Pérez');
      const laura = await tarjeta('Laura Gómez');
      expect(screen.queryByRole('form')).not.toBeInTheDocument();

      await usuario.click(
        within(laura).getByRole('button', { name: 'Registrar cuadre de Laura Gómez' }),
      );

      const formulario = within(laura).getByRole('form', { name: 'Cuadre de Laura Gómez' });
      expect(formulario).toHaveClass('@container/cuadre');
      expect(
        within(formulario).getByRole('button', { name: 'Continuar' }).parentElement,
      ).toHaveClass('grid', '@xs/cuadre:grid-cols-2');
      expect(within(carlos).queryByRole('form')).not.toBeInTheDocument();
      expect(
        within(carlos).getByRole('button', { name: 'Registrar cuadre de Carlos Pérez' }),
      ).toBeInTheDocument();
    });

    it('con los pagos plegados el cuadre incluye todos los pagos del grupo', async function () {
      const usuario = userEvent.setup();
      const registrado: CuadreRegistrado = {
        id: 50,
        fecha: '2026-11-19T15:00:00.000Z',
        repartidor: CON_MUCHOS.repartidor,
        montoEsperado: 5000,
        montoEntregado: 5000,
        diferencia: 0,
        cantidadPagos: 5,
        facturas: [],
      };
      registrar.mockResolvedValue(registrado);
      renderizarComo(ENCARGADA, '/cobros/efectivo');
      const carlos = await tarjeta('Carlos Pérez');

      await usuario.click(
        within(carlos).getByRole('button', { name: 'Registrar cuadre de Carlos Pérez' }),
      );
      expect(carlos).toHaveTextContent('Se incluirán 5 pagos');
      await usuario.type(within(carlos).getByLabelText('Monto entregado'), '5000');
      await usuario.click(within(carlos).getByRole('button', { name: 'Continuar' }));
      const confirmar = within(carlos).getByRole('button', { name: 'Sí, registrar cuadre' });
      expect(confirmar.parentElement).toHaveClass('grid', '@xs/cuadre:grid-cols-2');
      await usuario.click(confirmar);

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Cuadre de Carlos Pérez registrado: 5 pagos',
      );
      expect(registrar).toHaveBeenCalledWith({ repartidorId: 4, montoEntregado: 5000 });
      await waitFor(function () {
        expect(efectivo).toHaveBeenCalledTimes(2);
      });
    });
  });
});
