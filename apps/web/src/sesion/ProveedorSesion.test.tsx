import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { obtenerPerfil } from '../api/seguridad';
import { entrarCentral } from '../api/sesiones';
import { crearPerfil } from '../pruebas/sesion';
import { leerEmpresaPestana, leerToken } from './almacenamiento';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';

vi.mock('../api/sesiones', function () {
  return { entrarCentral: vi.fn(), cerrarSesionActual: vi.fn() };
});

vi.mock('../api/seguridad', function () {
  return { obtenerPerfil: vi.fn() };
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
        Entrar
      </button>
    </>
  );
}

function renderizar() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ProveedorSesion>
        <Consumidor />
      </ProveedorSesion>
    </QueryClientProvider>,
  );
}

describe('ProveedorSesion', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    vi.mocked(entrarCentral).mockReset();
    vi.mocked(obtenerPerfil).mockReset();
  });

  it('usa una sesión central por cookie y guarda solo el código de empresa por pestaña', async function () {
    vi.mocked(entrarCentral).mockResolvedValue({
      codigoEmpresa: 'bodega',
      venceEn: '2026-12-03T22:00:00Z',
    });
    vi.mocked(obtenerPerfil).mockResolvedValue(
      crearPerfil({ id: 9, nombre: 'Ana', rolPredeterminado: 'encargada' }),
    );
    renderizar();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Sesión de Ana')).toBeInTheDocument();
    expect(entrarCentral).toHaveBeenCalledWith({
      codigoEmpresa: 'bodega',
      identificador: 'ana@prueba.co',
      contrasena: 'clave',
    });
    expect(leerEmpresaPestana()).toBe('bodega');
    expect(leerToken()).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});
