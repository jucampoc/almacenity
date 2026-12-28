import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaConfirmarRegistro } from './PaginaConfirmarRegistro';

const TOKEN = 'k'.repeat(43);
const RUTA = '/confirmar-registro?empresa=bodega';

interface PeticionVista {
  url: string;
  cuerpo: string;
  cabeceras: string;
  direccion: string;
}

const peticiones: PeticionVista[] = [];
const fetchOriginal = globalThis.fetch;

function responder(url: string, opciones: RequestInit = {}): Promise<Response> {
  const cuerpo = typeof opciones.body === 'string' ? opciones.body : '';
  peticiones.push({
    url,
    cuerpo,
    cabeceras: JSON.stringify([...new Headers(opciones.headers)]),
    direccion: window.location.href,
  });
  const datos = url.endsWith('/condiciones')
    ? {
        textos: [
          { finalidad: 'terminos', version: 't-1', url: 'https://textos.prueba/t' },
          { finalidad: 'aviso_tratamiento', version: 'a-1', url: 'https://textos.prueba/a' },
        ],
      }
    : { codigoEmpresa: 'bodega', venceEn: '2027-01-20T00:00:00.000Z' };
  return Promise.resolve(Response.json(datos));
}

describe('el token del enlace no sale de la página (D233)', function () {
  beforeEach(function () {
    peticiones.length = 0;
    globalThis.fetch = responder as typeof fetch;
  });

  afterEach(function () {
    globalThis.fetch = fetchOriginal;
    window.history.replaceState(null, '', '/');
  });

  it('limpia la dirección antes de la primera petición y solo envía el token en el cuerpo de la verificación', async function () {
    const consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map(function (nivel) {
      return vi.spyOn(console, nivel).mockImplementation(function () {
        return undefined;
      });
    });
    window.history.replaceState(null, '', `${RUTA}#${TOKEN}`);
    const entradas = window.history.length;
    const enrutador = createBrowserRouter([
      { path: '/confirmar-registro', Component: PaginaConfirmarRegistro },
    ]);
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ContextoSesion value={crearSesion()}>
          <RouterProvider router={enrutador} />
        </ContextoSesion>
      </QueryClientProvider>,
    );
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText('Nombre'), 'Ana');
    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'clave-segura-1');
    await usuario.type(screen.getByLabelText('Confirma la contraseña'), 'clave-segura-1');
    await usuario.click(screen.getByLabelText(/Acepto los términos/));
    await usuario.click(screen.getByLabelText(/Acepto el aviso/));
    for (const enlace of container.querySelectorAll('a[target="_blank"]')) {
      expect(enlace).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
    }
    for (const recurso of container.querySelectorAll('[src]')) {
      expect(recurso.getAttribute('src')).toMatch(/^\/(?!\/)/);
    }
    expect(container.querySelector('script, iframe, link')).toBeNull();
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    await screen.findByText('Tu cuenta está lista');

    expect(peticiones).toHaveLength(2);
    for (const { url, cabeceras, direccion } of peticiones) {
      expect(url).toMatch(/^\/api\/seguridad\/registro-cliente\//);
      expect(`${url}${cabeceras}${direccion}`).not.toContain(TOKEN);
    }
    expect(peticiones[0].cuerpo).not.toContain(TOKEN);
    expect(JSON.parse(peticiones[1].cuerpo)).toMatchObject({ token: TOKEN });
    expect(window.location.href).toMatch(/\/confirmar-registro\?empresa=bodega$/);
    expect(window.history.length).toBe(entradas);
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(TOKEN);
    expect(container.innerHTML).not.toContain(TOKEN);
    for (const nivel of consola) {
      expect(JSON.stringify(nivel.mock.calls)).not.toContain(TOKEN);
      nivel.mockRestore();
    }
    enrutador.dispose();
  });
});
