import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { AccesoCompletado } from '@almacenity/tipos';
import {
  eliminarTotp,
  nuevoTotp,
  obtenerEstadoMfa,
  opcionesRegistroPasskey,
  regenerarCodigos,
} from '../api/mfa';
import { crearPasskey, passkeysDisponibles } from '../componentes/mfa/webauthn';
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

const ACCESO: AccesoCompletado = {
  metodo: 'central',
  codigoEmpresa: 'bodega',
  venceEn: '2026-12-03T22:00:00.000Z',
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
      codigosRecuperacionDeshabilitados: false,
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

  it('con los códigos deshabilitados lo explica y solo deja confirmar con otro factor', async function () {
    vi.mocked(obtenerEstadoMfa).mockResolvedValue({
      requerido: true,
      passkeys: [],
      totp: true,
      codigosRecuperacionDisponibles: 0,
      codigosRecuperacionDeshabilitados: true,
    });
    const usuario = userEvent.setup();
    renderizar(crearSesion());

    expect(
      await screen.findByText(/Tus códigos quedaron deshabilitados por demasiados intentos/),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Generar códigos nuevos' }));
    expect(screen.getByLabelText('Código de tu app de autenticación')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Usar un código de recuperación' }),
    ).not.toBeInTheDocument();
  });

  it('sin app y con los códigos deshabilitados no ofrece ningún código', async function () {
    vi.mocked(obtenerEstadoMfa).mockResolvedValue({
      requerido: true,
      passkeys: [{ id: 1, creadaEn: '2026-12-01T12:00:00.000Z', ultimoUsoEn: null }],
      totp: false,
      codigosRecuperacionDisponibles: 0,
      codigosRecuperacionDeshabilitados: true,
    });
    const usuario = userEvent.setup();
    renderizar(crearSesion());

    await usuario.click(await screen.findByRole('button', { name: 'Generar códigos nuevos' }));
    expect(
      screen.getByText(
        'Tus códigos de recuperación están deshabilitados y no sirven para confirmar.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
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

  async function confirmarConCodigo(usuario: ReturnType<typeof userEvent.setup>) {
    await usuario.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await usuario.type(screen.getByLabelText('Código de recuperación'), 'AAAA-BBBB-CCCC-DDDD');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));
  }

  it('al quitar un factor con un código de recuperación muestra su reemplazo', async function () {
    vi.mocked(eliminarTotp).mockResolvedValue({
      acceso: ACCESO,
      codigosRecuperacion: ['EEEE-FFFF-GGGG-HHHH'],
    });
    const usuario = userEvent.setup();
    renderizar(crearSesion({ completarAcceso: vi.fn().mockResolvedValue(undefined) }));
    await usuario.click(await screen.findByRole('button', { name: 'Quitar' }));
    await confirmarConCodigo(usuario);

    expect(await screen.findByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ya lo guardé' }));
    expect(screen.queryByText('EEEE-FFFF-GGGG-HHHH')).not.toBeInTheDocument();
  });

  it('al configurar otra app muestra primero el reemplazo y después la clave de la app', async function () {
    vi.mocked(nuevoTotp).mockResolvedValue({
      secreto: 'ABCDEFGHIJKLMNOP',
      uri: 'otpauth://totp/x',
      codigoReemplazo: 'EEEE-FFFF-GGGG-HHHH',
    });
    const usuario = userEvent.setup();
    renderizar(crearSesion());
    await usuario.click(await screen.findByRole('button', { name: 'Reemplazar' }));
    await confirmarConCodigo(usuario);

    expect(await screen.findByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ya lo guardé' }));
    expect(await screen.findByText('ABCD EFGH IJKL MNOP')).toBeInTheDocument();
  });

  it('si la llave de acceso se cancela, muestra el error y no pierde el reemplazo', async function () {
    vi.mocked(passkeysDisponibles).mockReturnValue(true);
    vi.mocked(opcionesRegistroPasskey).mockResolvedValue({
      codigoReemplazo: 'EEEE-FFFF-GGGG-HHHH',
    } as Awaited<ReturnType<typeof opcionesRegistroPasskey>>);
    vi.mocked(crearPasskey).mockRejectedValue(new Error('cancelada por la persona'));
    const usuario = userEvent.setup();
    renderizar(crearSesion());
    await usuario.click(await screen.findByRole('button', { name: /Agregar/ }));
    await confirmarConCodigo(usuario);

    expect(await screen.findByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(vi.mocked(crearPasskey).mock.calls[0][0]).not.toHaveProperty('codigoReemplazo');
  });
});
