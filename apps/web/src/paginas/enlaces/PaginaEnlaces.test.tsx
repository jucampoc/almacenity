import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EnlacesTienda } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { cambiarSubdominioPropio, obtenerEnlacesTienda } from '../../api/enlaces';
import { renderizarComo } from '../../pruebas/catalogo';
import type { RolDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/enlaces', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/enlaces')>();
  return { ...original, cambiarSubdominioPropio: vi.fn(), obtenerEnlacesTienda: vi.fn() };
});

const ENLACES: EnlacesTienda = {
  subdominio: 'supertoys',
  tienda: 'https://supertoys.almacenity.com',
  codigoMayorista: null,
  categorias: [
    { id: 4, nombre: 'Muñecas' },
    { id: 9, nombre: 'Carros' },
  ],
};

function abrir(enlaces: EnlacesTienda = ENLACES, rol: RolDePrueba = 'dueno') {
  vi.mocked(obtenerEnlacesTienda).mockResolvedValue(enlaces);
  return renderizarComo({ id: 4, nombre: 'Cuenta Ficticia', rolPredeterminado: rol }, '/enlaces');
}

describe('PaginaEnlaces', function () {
  beforeEach(function () {
    vi.mocked(obtenerEnlacesTienda).mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async function () {
        return new Response(null, { status: 503 });
      }),
    );
  });

  afterEach(function () {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('muestra el catálogo y el dominio de la empresa', async function () {
    abrir();

    const catalogo = await screen.findByRole('group', { name: 'Catálogo completo' });
    expect(within(catalogo).getByRole('link')).toHaveAttribute(
      'href',
      'https://supertoys.almacenity.com/catalogo',
    );
    expect(screen.getByRole('group', { name: 'supertoys.almacenity.com' })).toBeInTheDocument();
  });

  it('arma el enlace de la categoría elegida', async function () {
    const usuario = userEvent.setup();
    abrir();

    await usuario.selectOptions(await screen.findByLabelText('Categoría'), 'Carros');

    expect(within(screen.getByRole('group', { name: 'Carros' })).getByRole('link')).toHaveAttribute(
      'href',
      'https://supertoys.almacenity.com/catalogo?categoria=9',
    );
  });

  it('copia el enlace y, si el navegador no lo permite, lo dice', async function () {
    const usuario = userEvent.setup();
    const escribir = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValueOnce();
    abrir();
    const catalogo = await screen.findByRole('group', { name: 'Catálogo completo' });

    await usuario.click(within(catalogo).getByRole('button', { name: 'Copiar' }));
    expect(await within(catalogo).findByText('Enlace copiado')).toBeInTheDocument();
    expect(escribir).toHaveBeenCalledWith('https://supertoys.almacenity.com/catalogo');

    escribir.mockRejectedValueOnce(new Error('bloqueado'));
    await usuario.click(within(catalogo).getByRole('button', { name: 'Copiar' }));
    expect(await within(catalogo).findByText(/No se pudo copiar/)).toBeInTheDocument();
  });

  it('muestra el código QR y lo descarga como imagen', async function () {
    const usuario = userEvent.setup();
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA');
    const descargas: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      descargas.push(this.download);
    });
    abrir();
    const catalogo = await screen.findByRole('group', { name: 'Catálogo completo' });

    await usuario.click(within(catalogo).getByRole('button', { name: 'Ver QR' }));
    expect(
      within(catalogo).getByRole('img', { name: 'Código QR de Catálogo completo' }),
    ).toBeInTheDocument();
    await usuario.click(within(catalogo).getByRole('button', { name: 'Descargar QR' }));

    expect(descargas).toEqual(['qr-supertoys-catalogo.png']);
  });

  it('ofrece el enlace de la página de bienvenida y el camino para personalizarla', async function () {
    abrir();

    const fila = await screen.findByRole('group', { name: 'Página de bienvenida' });
    expect(within(fila).getByRole('link', { name: 'Personalizar' })).toHaveAttribute(
      'href',
      '/enlaces/bienvenida',
    );
    expect(
      within(fila).getByRole('link', { name: 'https://supertoys.almacenity.com/bienvenida' }),
    ).toBeInTheDocument();
  });

  it('lleva a configurar el catálogo mayorista y muestra su enlace solo si está activo', async function () {
    const codigo = 'a'.repeat(32);
    abrir({ ...ENLACES, codigoMayorista: codigo });
    const fila = await screen.findByRole('group', { name: 'Catálogo mayorista' });
    expect(within(fila).getByRole('link', { name: 'Configurar' })).toHaveAttribute(
      'href',
      '/enlaces/mayorista',
    );
    expect(
      within(fila).getByRole('link', {
        name: `https://supertoys.almacenity.com/mayorista/${codigo}`,
      }),
    ).toBeInTheDocument();
    cleanup();

    abrir();
    const apagada = await screen.findByRole('group', { name: 'Catálogo mayorista' });
    expect(within(apagada).getByText(/Está apagado/)).toBeInTheDocument();
    expect(within(apagada).getAllByRole('link')).toHaveLength(1);
  });

  it('cambia la dirección después de advertir y conserva el formulario si se rechaza', async function () {
    const usuario = userEvent.setup();
    abrir();
    const fila = await screen.findByRole('group', { name: 'supertoys.almacenity.com' });

    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar' }));
    expect(
      within(fila).getByText('Los enlaces que ya compartiste dejarán de abrir'),
    ).toBeInTheDocument();
    await usuario.type(within(fila).getByLabelText(/Dirección nueva/), 'Toys');
    expect(within(fila).getByText('toys.almacenity.com')).toBeInTheDocument();

    vi.mocked(cambiarSubdominioPropio).mockRejectedValueOnce(new ErrorApi(409, ['No disponible']));
    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar dirección' }));
    expect(await within(fila).findByText('No disponible')).toBeInTheDocument();

    vi.mocked(cambiarSubdominioPropio).mockResolvedValueOnce({
      subdominio: 'toys',
      cambiado: true,
    });
    vi.mocked(obtenerEnlacesTienda).mockResolvedValue({
      ...ENLACES,
      subdominio: 'toys',
      tienda: 'https://toys.almacenity.com',
    });
    await usuario.click(within(fila).getByRole('button', { name: 'Cambiar dirección' }));

    const nueva = await screen.findByRole('group', { name: 'toys.almacenity.com' });
    expect(await within(nueva).findByText(/La dirección cambió/)).toBeInTheDocument();
    expect(vi.mocked(cambiarSubdominioPropio).mock.calls[1][0]).toBe('toys');
  });

  it('sin dominio público no ofrece enlaces', async function () {
    abrir({ ...ENLACES, tienda: null });

    expect(await screen.findByText('La dirección pública no está configurada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar' })).toBeNull();
    expect(screen.getByRole('group', { name: 'supertoys' })).toBeInTheDocument();
  });

  it('un empleado no abre la página ni consulta los enlaces', async function () {
    abrir(ENLACES, 'encargada');

    await waitFor(function () {
      expect(screen.queryByRole('heading', { name: 'Enlaces y dominio' })).toBeNull();
    });
    expect(obtenerEnlacesTienda).not.toHaveBeenCalled();
  });
});
