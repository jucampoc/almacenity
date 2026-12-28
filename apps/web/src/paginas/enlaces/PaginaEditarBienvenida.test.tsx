import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PaginaBienvenidaEditable } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  guardarBienvenida,
  obtenerBienvenida,
  quitarLogoBienvenida,
  subirLogoBienvenida,
} from '../../api/enlaces';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/enlaces', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/enlaces')>();
  return {
    ...original,
    guardarBienvenida: vi.fn(),
    obtenerBienvenida: vi.fn(),
    quitarLogoBienvenida: vi.fn(),
    subirLogoBienvenida: vi.fn(),
  };
});

const PAGINA: PaginaBienvenidaEditable = {
  nombre: 'Super Toys',
  logoUrl: null,
  color: '#0b6aa2',
  mostrarCatalogo: true,
  enlaces: [
    { red: 'whatsapp', destino: '573001234567', titulo: null },
    { red: 'tiktok', destino: 'https://tiktok.com/@toys', titulo: null },
  ],
};

async function abrir() {
  vi.mocked(obtenerBienvenida).mockResolvedValue(PAGINA);
  renderizarComo(
    { id: 4, nombre: 'Cuenta Ficticia', rolPredeterminado: 'dueno' },
    '/enlaces/bienvenida',
  );
  return screen.findByRole('button', { name: 'Guardar cambios' });
}

function nombresEnVistaPrevia(): (string | null)[] {
  return within(screen.getByTestId('vista-previa'))
    .getAllByRole('link', { hidden: true })
    .map(function (enlace) {
      return enlace.textContent;
    });
}

describe('PaginaEditarBienvenida', function () {
  beforeEach(function () {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async function () {
        return new Response(null, { status: 503 });
      }),
    );
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('agrega, ordena y quita enlaces, los muestra en la vista previa y los guarda', async function () {
    const usuario = userEvent.setup();
    vi.mocked(guardarBienvenida).mockResolvedValue(PAGINA);
    const guardar = await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Agregar Otro enlace' }));
    await usuario.type(screen.getByLabelText(/Nombre del botón/), 'Cómo llegar');
    await usuario.type(screen.getByLabelText(/Dirección de Otro enlace/), 'https://mapa.test');
    await usuario.click(screen.getByRole('button', { name: 'Subir Otro enlace, posición 3' }));
    await usuario.click(screen.getByRole('button', { name: 'Quitar WhatsApp, posición 1' }));
    await usuario.click(screen.getByRole('checkbox'));
    expect(nombresEnVistaPrevia()).toEqual(['Cómo llegar', 'TikTok']);
    expect(guardarBienvenida).not.toHaveBeenCalled();

    await usuario.click(guardar);
    expect(await screen.findByText('La página de bienvenida se guardó.')).toBeInTheDocument();
    expect(vi.mocked(guardarBienvenida).mock.calls[0][0]).toEqual({
      color: '#0b6aa2',
      mostrarCatalogo: false,
      enlaces: [
        { red: 'otro', destino: 'https://mapa.test', titulo: 'Cómo llegar' },
        { red: 'tiktok', destino: 'https://tiktok.com/@toys', titulo: null },
      ],
    });
  });

  it('si la API rechaza un enlace, muestra el motivo y conserva lo escrito', async function () {
    const usuario = userEvent.setup();
    vi.mocked(guardarBienvenida).mockRejectedValue(new ErrorApi(400, ['El enlace no es válido.']));
    const guardar = await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Agregar Facebook' }));
    await usuario.type(screen.getByLabelText(/Dirección de Facebook/), 'ejemplo.test');
    await usuario.click(guardar);

    expect(await screen.findByText('El enlace no es válido.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Dirección de Facebook/)).toHaveValue('ejemplo.test');
  });

  it('cambiar el logo no descarta los enlaces sin guardar', async function () {
    const usuario = userEvent.setup();
    const logoUrl = '/api/archivos/empresas/7/logos/7/a.webp';
    vi.mocked(subirLogoBienvenida).mockResolvedValue({ ...PAGINA, logoUrl });
    vi.mocked(quitarLogoBienvenida).mockResolvedValue(PAGINA);
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Agregar YouTube' }));

    const archivo = new File(['x'], 'logo.png', { type: 'image/png' });
    await usuario.upload(screen.getByLabelText('Elegir el logo'), archivo);
    expect(await screen.findByAltText('Logo actual de Super Toys')).toHaveAttribute('src', logoUrl);
    expect(vi.mocked(subirLogoBienvenida).mock.calls[0][0]).toBe(archivo);

    await usuario.click(screen.getByRole('button', { name: 'Quitar logo' }));
    await waitFor(function () {
      expect(screen.queryByAltText('Logo actual de Super Toys')).toBeNull();
    });
    expect(screen.getByLabelText(/Dirección de YouTube/)).toBeInTheDocument();
    expect(guardarBienvenida).not.toHaveBeenCalled();
  });
});
