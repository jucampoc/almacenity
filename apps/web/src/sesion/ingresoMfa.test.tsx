import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { IngresoMfaPendiente } from '@almacenity/tipos';
import { obtenerPerfil } from '../api/seguridad';
import { entrarCentral } from '../api/sesiones';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';

vi.mock('../api/sesiones', function () {
  return { entrarCentral: vi.fn(), cerrarSesionActual: vi.fn() };
});

vi.mock('../api/seguridad', function () {
  return { obtenerPerfil: vi.fn() };
});

const pendiente: IngresoMfaPendiente = {
  token: '1.' + 'a'.repeat(43),
  venceEn: '2026-12-03T22:00:00Z',
  requiere: 'verificacion',
};

function Consumidor() {
  const sesion = useSesion();
  return (
    <>
      <p>{sesion.ingresoMfa ? sesion.ingresoMfa.ingreso.requiere : 'Sin MFA pendiente'}</p>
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

describe('ingreso MFA de cuenta central', function () {
  beforeEach(function () {
    vi.mocked(entrarCentral).mockReset();
    vi.mocked(obtenerPerfil).mockReset();
  });

  it('mantiene el paso MFA devuelto por la entrada central y no carga perfil antes de verificarlo', async function () {
    vi.mocked(entrarCentral).mockResolvedValue({
      codigoEmpresa: 'bodega',
      mfa: pendiente,
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProveedorSesion>
          <Consumidor />
        </ProveedorSesion>
      </QueryClientProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('verificacion')).toBeInTheDocument();
    expect(obtenerPerfil).not.toHaveBeenCalled();
  });
});
