import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { iniciarSesion, obtenerPerfil } from '../api/seguridad';
import { entrarCentral } from '../api/sesiones';
import { crearPerfil } from '../pruebas/sesion';
import { leerEmpresaPestana, leerToken } from './almacenamiento';
import { ProveedorSesion } from './ProveedorSesion';
import { useSesion } from './useSesion';

vi.mock('../api/seguridad', function () {
  return { iniciarSesion: vi.fn(), obtenerPerfil: vi.fn() };
});

vi.mock('../api/sesiones', function () {
  return { entrarCentral: vi.fn(), cerrarSesionActual: vi.fn() };
});

const iniciarSimulado = vi.mocked(iniciarSesion);
const entrarSimulado = vi.mocked(entrarCentral);
const obtenerPerfilSimulado = vi.mocked(obtenerPerfil);

const INGRESO = {
  token: '1.' + 'a'.repeat(43),
  venceEn: '2026-12-03T12:10:00.000Z',
  requiere: 'enrolamiento' as const,
};

function Consumidor() {
  const sesion = useSesion();
  return (
    <div>
      <p>{sesion.usuario ? `Con sesión: ${sesion.usuario.nombre}` : 'Sin sesión'}</p>
      <p>{sesion.ingresoMfa ? `MFA ${sesion.ingresoMfa.metodo}` : 'Sin MFA pendiente'}</p>
      <button
        type="button"
        onClick={function () {
          void sesion.iniciarSesion('3000000000', 'clave');
        }}
      >
        Heredado
      </button>
      <button
        type="button"
        onClick={function () {
          void sesion.iniciarSesionCentral('bodega', 'ana@prueba.co', 'clave');
        }}
      >
        Central
      </button>
      <button
        type="button"
        onClick={function () {
          void sesion.completarAcceso({
            metodo: 'heredado',
            tokenAcceso: 'token-con-mfa',
            usuario: { id: 9, nombre: 'Ana', clase: 'dueno' },
          });
        }}
      >
        Completar heredado
      </button>
      <button
        type="button"
        onClick={function () {
          void sesion.completarAcceso({
            metodo: 'central',
            codigoEmpresa: 'bodega',
            venceEn: '2026-12-04T00:00:00.000Z',
          });
        }}
      >
        Completar central
      </button>
    </div>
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

describe('ingreso con verificación en dos pasos', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    iniciarSimulado.mockReset();
    entrarSimulado.mockReset();
    obtenerPerfilSimulado.mockReset();
    obtenerPerfilSimulado.mockResolvedValue(
      crearPerfil({ id: 9, nombre: 'Ana', rolPredeterminado: 'dueno' }),
    );
  });

  it('el inicio heredado con MFA pendiente no guarda token ni carga el perfil hasta completar', async function () {
    iniciarSimulado.mockResolvedValue({ mfa: INGRESO });
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Heredado' }));

    expect(await screen.findByText('MFA heredado')).toBeInTheDocument();
    expect(leerToken()).toBeNull();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(obtenerPerfilSimulado).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: 'Completar heredado' }));

    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();
    expect(screen.getByText('Sin MFA pendiente')).toBeInTheDocument();
    expect(leerToken()).toBe('token-con-mfa');
  });

  it('la entrada central con MFA pendiente no fija la empresa de la pestaña hasta completar', async function () {
    entrarSimulado.mockResolvedValue({ codigoEmpresa: 'bodega', mfa: INGRESO });
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Central' }));

    expect(await screen.findByText('MFA central')).toBeInTheDocument();
    expect(leerEmpresaPestana()).toBeNull();
    expect(obtenerPerfilSimulado).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: 'Completar central' }));

    await waitFor(function () {
      expect(leerEmpresaPestana()).toBe('bodega');
    });
    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();
    expect(leerToken()).toBeNull();
  });

  it('sin MFA pendiente el inicio heredado sigue igual', async function () {
    iniciarSimulado.mockResolvedValue({
      tokenAcceso: 'token-normal',
      usuario: { id: 9, nombre: 'Ana', clase: 'empleado' },
    });
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Heredado' }));

    expect(await screen.findByText('Con sesión: Ana')).toBeInTheDocument();
    expect(leerToken()).toBe('token-normal');
  });
});
