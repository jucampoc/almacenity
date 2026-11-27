import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DetalleDevolucion, ResumenDevolucion } from '@almacenity/tipos';
import { obtenerResumenAlertas } from '../../api/inventario';
import { listarDevoluciones, obtenerDevolucion } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';
import type { UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, listarDevoluciones: vi.fn(), obtenerDevolucion: vi.fn() };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const listarSimulado = vi.mocked(listarDevoluciones);
const obtenerSimulado = vi.mocked(obtenerDevolucion);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};

const RESUMEN: ResumenDevolucion = {
  id: 31,
  fecha: '2026-11-03T15:00:00.000Z',
  estado: 'aprobada',
  cantidad: 1,
  motivo: 'Llegó con la tapa rota',
  montoCredito: 22000,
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
  resolucion: { fecha: '2026-11-04T15:00:00.000Z', usuario: { id: 2, nombre: 'Encargada' } },
};

const DETALLE: DetalleDevolucion = {
  ...RESUMEN,
  fotos: [
    { id: 7, url: '/api/archivos/devoluciones/7.webp' },
    { id: 9, url: '/api/archivos/devoluciones/9.webp' },
  ],
};

describe('PaginaDevolucion', function () {
  beforeEach(function () {
    listarSimulado.mockReset();
    obtenerSimulado.mockReset();
    listarSimulado.mockResolvedValue({
      devoluciones: [RESUMEN],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
    obtenerSimulado.mockResolvedValue(DETALLE);
  });

  describe('navegación y filtro conservado', function () {
    it('la tarjeta abre el detalle con el filtro y "Volver" regresa al listado filtrado', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/devoluciones?estado=aprobada');
      const enlace = await screen.findByRole('link', { name: 'Ver devolución #31' });
      expect(enlace).toHaveAttribute('href', '/devoluciones/31?estado=aprobada');

      await usuario.click(enlace);

      expect(enrutador.state.location.pathname).toBe('/devoluciones/31');
      expect(enrutador.state.location.search).toBe('?estado=aprobada');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Devolución #31' }),
      ).toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledWith(31);
      const volver = screen.getByRole('link', { name: 'Volver a devoluciones' });
      expect(volver).toHaveAttribute('href', '/devoluciones?estado=aprobada');

      await usuario.click(volver);

      expect(enrutador.state.location.pathname).toBe('/devoluciones');
      expect(enrutador.state.location.search).toBe('?estado=aprobada');
      expect(
        await within(screen.getByRole('group', { name: 'Filtrar por estado' })).findByRole(
          'button',
          { name: 'Aprobadas', pressed: true },
        ),
      ).toBeInTheDocument();
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'aprobada', pagina: 1 });
      });
    });

    it('al abrir directamente un enlace del detalle con filtro, "Volver" lo conserva', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/devoluciones/31?estado=pendiente');

      await screen.findByRole('heading', { level: 1, name: 'Devolución #31' });
      expect(listarSimulado).not.toHaveBeenCalled();

      await usuario.click(screen.getByRole('link', { name: 'Volver a devoluciones' }));

      expect(enrutador.state.location.search).toBe('?estado=pendiente');
      await waitFor(function () {
        expect(listarSimulado).toHaveBeenLastCalledWith({ estado: 'pendiente', pagina: 1 });
      });
    });

    it('sin filtro la tarjeta y "Volver" usan las rutas simples', async function () {
      const usuario = userEvent.setup();
      renderizarComo(ENCARGADA, '/devoluciones');

      const enlace = await screen.findByRole('link', { name: 'Ver devolución #31' });
      expect(enlace).toHaveAttribute('href', '/devoluciones/31');

      await usuario.click(enlace);

      expect(await screen.findByRole('link', { name: 'Volver a devoluciones' })).toHaveAttribute(
        'href',
        '/devoluciones',
      );
    });
  });

  describe('card del listado', function () {
    it('tiene solo dos enlaces sin anidar: el que abre el detalle sobre toda la card y el del pedido', async function () {
      renderizarComo(ENCARGADA, '/devoluciones?estado=aprobada');
      const card = await screen.findByRole('listitem', { name: 'Devolución #31' });

      const enlaces = within(card).getAllByRole('link');
      expect(
        enlaces.map(function (enlace) {
          return [
            enlace.getAttribute('aria-label') ?? enlace.textContent,
            enlace.getAttribute('href'),
          ];
        }),
      ).toEqual([
        ['Ver devolución #31', '/devoluciones/31?estado=aprobada'],
        ['Pedido #15', '/pedidos/15'],
      ]);
      for (const enlace of enlaces) {
        expect(enlace.querySelector('a')).toBeNull();
        expect(enlace.parentElement?.closest('a')).toBeNull();
      }
      expect(enlaces[0].className).toContain('after:absolute');
      expect(enlaces[0].className).toContain('after:inset-0');
      expect(card.className).toContain('relative');
      expect(card.className).toContain('hover:border-borde-interactivo');
      expect(card.className).toContain('focus-within:border-borde-interactivo');
      expect(enlaces[1].className).toContain('relative');
      expect(enlaces[1].className).toContain('z-10');
    });

    it('el enlace del pedido lleva al pedido y no al detalle de la devolución', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/devoluciones?estado=aprobada');
      const card = await screen.findByRole('listitem', { name: 'Devolución #31' });

      await usuario.click(within(card).getByRole('link', { name: 'Pedido #15' }));

      expect(enrutador.state.location.pathname).toBe('/pedidos/15');
      expect(obtenerSimulado).not.toHaveBeenCalled();
    });

    it('con el teclado, el enlace principal de la card abre el detalle', async function () {
      const usuario = userEvent.setup();
      const enrutador = renderizarComo(ENCARGADA, '/devoluciones');
      const card = await screen.findByRole('listitem', { name: 'Devolución #31' });
      const principal = within(card).getByRole('link', { name: 'Ver devolución #31' });

      principal.focus();
      await usuario.keyboard('{Enter}');

      expect(enrutador.state.location.pathname).toBe('/devoluciones/31');
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Devolución #31' }),
      ).toBeInTheDocument();
    });
  });

  describe('fotos', function () {
    it('muestra cada foto en orden y la abre en una pestaña nueva', async function () {
      renderizarComo(ENCARGADA, '/devoluciones/31');

      const lista = await screen.findByRole('list', { name: 'Fotos de la devolución' });
      const imagenes = within(lista).getAllByRole('img');
      expect(
        imagenes.map(function (imagen) {
          return [imagen.getAttribute('src'), imagen.getAttribute('alt')];
        }),
      ).toEqual([
        ['/api/archivos/devoluciones/7.webp', 'Foto 1 de la devolución #31'],
        ['/api/archivos/devoluciones/9.webp', 'Foto 2 de la devolución #31'],
      ]);
      const enlace = within(lista).getByRole('link', { name: 'Abrir foto 1 de la devolución #31' });
      expect(enlace).toHaveAttribute('href', '/api/archivos/devoluciones/7.webp');
      expect(enlace).toHaveAttribute('target', '_blank');
      expect(enlace).toHaveAttribute('rel', 'noreferrer');
    });

    it('sin fotos lo indica', async function () {
      obtenerSimulado.mockResolvedValue({ ...DETALLE, fotos: [] });
      renderizarComo(ENCARGADA, '/devoluciones/31');

      expect(await screen.findByText('Sin fotos')).toBeInTheDocument();
      expect(
        screen.queryByRole('list', { name: 'Fotos de la devolución' }),
      ).not.toBeInTheDocument();
    });
  });
});
