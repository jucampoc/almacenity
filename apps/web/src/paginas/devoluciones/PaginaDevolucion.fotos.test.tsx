import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { DetalleDevolucion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerResumenAlertas } from '../../api/inventario';
import {
  clavesVentas,
  listarDevoluciones,
  obtenerDevolucion,
  subirFotoDevolucion,
} from '../../api/ventas';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { rutas } from '../../rutas/enrutador';
import { ContextoSesion } from '../../sesion/contexto';
import { obtenerEstado } from '../../pruebas/consultas';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return {
    ...original,
    listarDevoluciones: vi.fn(),
    obtenerDevolucion: vi.fn(),
    subirFotoDevolucion: vi.fn(),
  };
});

vi.mock('../../api/inventario', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/inventario')>();
  return { ...original, obtenerResumenAlertas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerDevolucion);
const subirSimulado = vi.mocked(subirFotoDevolucion);
const listarSimulado = vi.mocked(listarDevoluciones);
vi.mocked(obtenerResumenAlertas).mockResolvedValue({ total: 0, agotadas: 0 });

const ENCARGADA: UsuarioDePrueba = {
  id: 2,
  nombre: 'Encargada de prueba',
  rolPredeterminado: 'encargada',
};
const URL_FOTO = '/api/archivos/devoluciones/31/a.webp';

const PENDIENTE: DetalleDevolucion = {
  id: 31,
  fecha: '2026-11-03T15:00:00.000Z',
  estado: 'pendiente',
  cantidad: 1,
  motivo: 'Llegó con la tapa rota',
  montoCredito: 0,
  fotos: [],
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
};
const CON_FOTO: DetalleDevolucion = { ...PENDIENTE, fotos: [{ id: 5, url: URL_FOTO }] };

function crearArchivo(nombre = 'tapa.jpg', tipo = 'image/jpeg', bytes = 10) {
  return new File([new Uint8Array(bytes)], nombre, { type: tipo });
}

function renderizar(ruta = '/devoluciones/31') {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario: ENCARGADA })}>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return clienteConsultas;
}

async function abrirDetalle() {
  return screen.findByRole('heading', { level: 1, name: 'Devolución #31' });
}

function seccionFotos() {
  return screen.getByRole('region', { name: 'Fotos' });
}

function entrada() {
  return screen.getByLabelText('Elegir foto de la devolución');
}

describe('PaginaDevolucion: adjuntar fotos', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    subirSimulado.mockReset();
    listarSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(PENDIENTE);
    subirSimulado.mockResolvedValue(CON_FOTO);
    listarSimulado.mockResolvedValue({
      devoluciones: [{ ...PENDIENTE, fotos: 0 }],
      total: 1,
      pagina: 1,
      porPagina: 20,
      totalPaginas: 1,
    });
  });

  describe('éxito', function () {
    it('sube la foto, muestra el detalle actualizado y marca el listado para refrescar el conteo', async function () {
      const usuario = userEvent.setup();
      const clienteConsultas = renderizar('/devoluciones?estado=pendiente');
      await usuario.click(await screen.findByRole('link', { name: 'Ver devolución #31' }));
      await abrirDetalle();
      const lista = clavesVentas.listaDevoluciones({ estado: 'pendiente' });
      expect(within(seccionFotos()).getByText('Sin fotos')).toBeInTheDocument();
      expect(
        within(seccionFotos()).getByText('JPEG, PNG o WebP de hasta 10 MB'),
      ).toBeInTheDocument();
      const archivo = crearArchivo();

      await usuario.upload(entrada(), archivo);

      expect(
        await within(seccionFotos()).findByRole('img', { name: 'Foto 1 de la devolución #31' }),
      ).toHaveAttribute('src', URL_FOTO);
      expect(subirSimulado).toHaveBeenCalledTimes(1);
      expect(subirSimulado).toHaveBeenCalledWith(31, archivo);
      expect(obtenerEstado()).toHaveTextContent('Foto agregada a la devolución');
      expect(within(seccionFotos()).queryByText('Sin fotos')).not.toBeInTheDocument();
      expect(clienteConsultas.getQueryData(clavesVentas.devolucion(31))).toEqual(CON_FOTO);
      expect(obtenerSimulado).toHaveBeenCalledTimes(1);
      expect(clienteConsultas.getQueryState(lista)?.isInvalidated).toBe(true);
      expect(within(seccionFotos()).getByRole('button', { name: 'Adjuntar foto' })).toBeEnabled();
    });

    it('mientras sube bloquea el botón y no envía otra foto', async function () {
      const usuario = userEvent.setup();
      let responder: (detalle: DetalleDevolucion) => void = function () {};
      subirSimulado.mockReturnValue(
        new Promise(function (resolver) {
          responder = resolver;
        }),
      );
      renderizar();
      await abrirDetalle();

      await usuario.upload(entrada(), crearArchivo('una.jpg'));
      const boton = within(seccionFotos()).getByRole('button', { name: 'Subiendo foto…' });
      expect(boton).toBeDisabled();
      await usuario.upload(entrada(), crearArchivo('otra.jpg'));

      expect(subirSimulado).toHaveBeenCalledTimes(1);

      responder(CON_FOTO);
      expect(
        await within(seccionFotos()).findByRole('img', { name: 'Foto 1 de la devolución #31' }),
      ).toBeInTheDocument();
      expect(subirSimulado).toHaveBeenCalledTimes(1);
    });
  });

  describe('errores', function () {
    it.each([
      [400, 'El archivo no es una imagen válida (JPEG, PNG o WebP)'],
      [409, 'Solo se pueden agregar fotos a devoluciones pendientes; esta ya fue aprobada'],
    ])(
      'un %s de la api se muestra sin perder el detalle y permite volver a intentar',
      async function (estado, mensaje) {
        const usuario = userEvent.setup();
        subirSimulado.mockRejectedValueOnce(new ErrorApi(estado, [mensaje]));
        renderizar();
        await abrirDetalle();

        await usuario.upload(entrada(), crearArchivo());

        expect(await within(seccionFotos()).findByRole('alert')).toHaveTextContent(mensaje);
        expect(
          screen.getByRole('heading', { level: 1, name: 'Devolución #31' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Llegó con la tapa rota')).toBeInTheDocument();
        expect(within(seccionFotos()).getByText('Sin fotos')).toBeInTheDocument();
        expect(within(seccionFotos()).getByRole('button', { name: 'Adjuntar foto' })).toBeEnabled();

        await usuario.upload(entrada(), crearArchivo());

        expect(
          await within(seccionFotos()).findByRole('img', { name: 'Foto 1 de la devolución #31' }),
        ).toBeInTheDocument();
        expect(within(seccionFotos()).queryByRole('alert')).not.toBeInTheDocument();
        expect(subirSimulado).toHaveBeenCalledTimes(2);
      },
    );

    it.each([
      [
        'un formato no admitido',
        crearArchivo('tapa.gif', 'image/gif'),
        'tapa.gif: el formato debe ser JPG, PNG o WebP',
      ],
      [
        'un archivo de más de 10 MB',
        crearArchivo('grande.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
        'grande.jpg: pesa más de 10 MB',
      ],
    ])('rechaza %s sin llamar a la api', async function (_caso, archivo, mensaje) {
      const usuario = userEvent.setup({ applyAccept: false });
      renderizar();
      await abrirDetalle();

      await usuario.upload(entrada(), archivo);

      expect(within(seccionFotos()).getByRole('alert')).toHaveTextContent(mensaje);
      expect(subirSimulado).not.toHaveBeenCalled();
    });
  });

  describe('estado', function () {
    it.each(['aprobada', 'rechazada'] as const)(
      'una devolución %s no ofrece adjuntar fotos',
      async function (estado) {
        obtenerSimulado.mockResolvedValue({
          ...CON_FOTO,
          estado,
          resolucion: {
            fecha: '2026-11-04T15:00:00.000Z',
            usuario: { id: 2, nombre: 'Encargada' },
          },
        });
        renderizar();
        await abrirDetalle();

        expect(
          within(seccionFotos()).getByRole('img', { name: 'Foto 1 de la devolución #31' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Adjuntar foto' })).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Elegir foto de la devolución')).not.toBeInTheDocument();
      },
    );

    it('con 10 fotos deshabilita la opción e indica el máximo', async function () {
      obtenerSimulado.mockResolvedValue({
        ...PENDIENTE,
        fotos: Array.from({ length: 10 }, function (_valor, indice) {
          return { id: indice + 1, url: `/api/archivos/devoluciones/31/${indice}.webp` };
        }),
      });
      renderizar();
      await abrirDetalle();

      await waitFor(function () {
        expect(
          within(seccionFotos()).getByRole('button', { name: 'Adjuntar foto' }),
        ).toBeDisabled();
      });
      expect(
        within(seccionFotos()).getByText('Ya tiene el máximo de 10 fotos'),
      ).toBeInTheDocument();
    });
  });
});
