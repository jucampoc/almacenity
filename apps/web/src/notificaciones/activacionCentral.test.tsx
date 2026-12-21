import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { obtenerPerfil } from '../api/seguridad';
import { entrarCentral } from '../api/sesiones';
import { crearPerfil } from '../pruebas/sesion';
import { ProveedorSesion } from '../sesion/ProveedorSesion';
import { useSesion } from '../sesion/useSesion';

vi.mock('../api/seguridad', function () {
  return { obtenerPerfil: vi.fn() };
});

vi.mock('../api/sesiones', function () {
  return { entrarCentral: vi.fn(), cerrarSesionActual: vi.fn() };
});

function Consumidor() {
  const sesion = useSesion();
  return (
    <>
      <p>{sesion.usuario ? `Sesión de ${sesion.usuario.nombre}` : 'Sin sesión'}</p>
      <button
        type="button"
        onClick={function () {
          void sesion.iniciarSesionCentral('bodega', 'ana@prueba.co', 'clave');
        }}
      >
        Ingresar
      </button>
    </>
  );
}

describe('notificaciones tras activar la sesión central', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(entrarCentral).mockReset();
    vi.mocked(obtenerPerfil).mockReset();
  });

  it('carga el perfil de la cuenta después de entrar con el flujo central', async function () {
    vi.mocked(entrarCentral).mockResolvedValue({
      codigoEmpresa: 'bodega',
      venceEn: '2026-12-03T22:00:00Z',
    });
    vi.mocked(obtenerPerfil).mockResolvedValue(
      crearPerfil({ id: 7, nombre: 'Ana', rolPredeterminado: 'encargada' }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProveedorSesion>
          <Consumidor />
        </ProveedorSesion>
      </QueryClientProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Sesión de Ana')).toBeInTheDocument();
    expect(entrarCentral).toHaveBeenCalledWith({
      codigoEmpresa: 'bodega',
      identificador: 'ana@prueba.co',
      contrasena: 'clave',
    });
  });
});
