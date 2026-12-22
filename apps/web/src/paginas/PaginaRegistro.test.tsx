import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { obtenerConfiguracionPublica } from '../api/configuracion';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { PaginaRegistro } from './PaginaRegistro';

vi.mock('../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

const configuracionSimulada = vi.mocked(obtenerConfiguracionPublica);

function paginaSimple(texto: string) {
  return function () {
    return <p>{texto}</p>;
  };
}

function renderizar(sesion: ValorSesion) {
  const enrutador = createMemoryRouter(
    [
      { path: '/registro', Component: PaginaRegistro },
      { path: '/inicio', Component: paginaSimple('Inicio') },
    ],
    { initialEntries: ['/registro'] },
  );
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

function sinFormulario() {
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(document.querySelector('input')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Crear cuenta' })).not.toBeInTheDocument();
}

describe('PaginaRegistro (D249)', function () {
  beforeEach(function () {
    configuracionSimulada.mockReset();
  });

  it.each([
    ['disponible', 'Ir al carrito', '/catalogo/carrito', /se crea con tu correo al comprar/],
    ['no_configurada', 'Ver el catálogo', '/catalogo', /se crean con correo electrónico/],
    ['no_disponible', 'Ver el catálogo', '/catalogo', /Inténtalo más tarde/],
  ] as const)(
    'con la compra central %s no ofrece registro por teléfono',
    async function (compraCentral, enlace, destino, texto) {
      configuracionSimulada.mockResolvedValue({
        whatsappBodega: null,
        comprasDisponibles: true,
        compraCentral,
      });
      renderizar(crearSesion());

      expect(await screen.findByRole('link', { name: enlace })).toHaveAttribute('href', destino);
      expect(screen.getByText(texto)).toBeVisible();
      expect(screen.queryByText(/teléfono/i)).not.toBeInTheDocument();
      expect(document.title).toContain('Crear cuenta');
      sinFormulario();
    },
  );

  it('con la compra central disponible explica que una cuenta existente entra y completa sus datos', async function () {
    configuracionSimulada.mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: 'disponible',
    });
    renderizar(crearSesion());

    expect(
      await screen.findByText(/Si ya tienes una cuenta, allí mismo inicias sesión/),
    ).toBeVisible();
  });

  it('si no se puede consultar la configuración falla cerrado', async function () {
    configuracionSimulada.mockRejectedValue(new Error('sin red'));
    renderizar(crearSesion());

    expect(await screen.findByText(/Inténtalo más tarde/)).toBeVisible();
    sinFormulario();
  });

  it('con la empresa suspendida muestra el aviso', async function () {
    configuracionSimulada.mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: false,
      compraCentral: 'disponible',
    });
    renderizar(crearSesion());

    expect(
      await screen.findByRole('heading', { name: 'Esta tienda no recibe pedidos por ahora' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
    sinFormulario();
  });

  it('con una sesión iniciada redirige al inicio', async function () {
    configuracionSimulada.mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: 'no_configurada',
    });
    const enrutador = renderizar(
      crearSesion({ usuario: { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' } }),
    );

    expect(await screen.findByText('Inicio')).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/inicio');
  });
});
