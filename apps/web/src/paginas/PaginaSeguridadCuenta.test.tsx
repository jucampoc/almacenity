import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { eliminarTotp, obtenerEstadoMfa, regenerarCodigos } from '../api/mfa';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { PaginaSeguridadCuenta } from './PaginaSeguridadCuenta';

vi.mock('../api/mfa', function () {
  return {
    clavesMfa: { estado: ['seguridad', 'mfa'] },
    obtenerEstadoMfa: vi.fn(),
    opcionesReautenticacion: vi.fn(),
    nuevoTotp: vi.fn(),
    confirmarTotp: vi.fn(),
    eliminarTotp: vi.fn(),
    opcionesRegistroPasskey: vi.fn(),
    registrarPasskey: vi.fn(),
    eliminarPasskey: vi.fn(),
    regenerarCodigos: vi.fn(),
  };
});

vi.mock('../componentes/mfa/webauthn', function () {
  return {
    MENSAJE_PASSKEY_CANCELADA: 'cancelada',
    passkeysDisponibles: vi.fn().mockReturnValue(false),
    crearPasskey: vi.fn(),
    usarPasskey: vi.fn(),
  };
});

const ACCESO = {
  metodo: 'heredado' as const,
  tokenAcceso: 'token-nuevo',
  usuario: { id: 9, nombre: 'Ana', clase: 'dueno' as const },
};

function renderizar(sesion: ValorSesion) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ContextoSesion value={sesion}>
        <MemoryRouter>
          <PaginaSeguridadCuenta />
        </MemoryRouter>
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

describe('PaginaSeguridadCuenta', function () {
  beforeEach(function () {
    vi.mocked(obtenerEstadoMfa).mockResolvedValue({
      requerido: true,
      passkeys: [],
      totp: true,
      codigosRecuperacionDisponibles: 4,
    });
  });

  it('pide reautenticación antes de generar códigos nuevos y renueva el acceso', async function () {
    vi.mocked(regenerarCodigos).mockResolvedValue({
      acceso: ACCESO,
      codigosRecuperacion: ['AAAA-BBBB-CCCC-DDDD'],
    });
    const completarAcceso = vi.fn().mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(crearSesion({ completarAcceso }));

    expect(await screen.findByText('Te quedan 4 códigos sin usar.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Generar códigos nuevos' }));
    expect(regenerarCodigos).not.toHaveBeenCalled();
    await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(regenerarCodigos).toHaveBeenCalledWith({ tipo: 'totp', codigo: '123456' });
    expect(completarAcceso).toHaveBeenCalledWith(ACCESO);
    expect(await screen.findByText('AAAA-BBBB-CCCC-DDDD')).toBeInTheDocument();
  });

  it('muestra el rechazo de la API al quitar el último factor', async function () {
    const { ErrorApi } = await import('../api/cliente');
    vi.mocked(eliminarTotp).mockRejectedValue(
      new ErrorApi(409, ['No puedes quitar tu único factor. Agrega otro antes de quitar este.']),
    );
    const usuario = userEvent.setup();
    renderizar(crearSesion());

    await usuario.click(await screen.findByRole('button', { name: 'Quitar' }));
    await usuario.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await usuario.type(screen.getByLabelText('Código de recuperación'), 'AAAA-BBBB-CCCC-DDDD');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(
      await screen.findByText(
        'No puedes quitar tu único factor. Agrega otro antes de quitar este.',
      ),
    ).toBeInTheDocument();
  });
});
