import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EnlacesTienda } from '@almacenity/tipos';
import { obtenerEnlacesTienda } from '../../api/enlaces';
import { renderizarComo } from '../../pruebas/catalogo';
import type { RolDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/enlaces', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/enlaces')>();
  return { ...original, obtenerEnlacesTienda: vi.fn() };
});

const ENLACES: EnlacesTienda = {
  subdominio: 'supertoys',
  tienda: 'https://supertoys.almacenity.com',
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
