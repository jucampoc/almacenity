import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ErrorApi } from '../api/cliente';
import {
  confirmarTotpIngreso,
  estadoIngreso,
  nuevoTotpIngreso,
  usarCodigoIngreso,
  verificarTotpIngreso,
} from '../api/mfa';
import { crearSesion } from '../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { AVISO_SIN_FACTORES, PaginaVerificacionMfa } from './PaginaVerificacionMfa';

vi.mock('../api/mfa', function () {
  return {
    estadoIngreso: vi.fn(),
    nuevoTotpIngreso: vi.fn(),
    confirmarTotpIngreso: vi.fn(),
    verificarTotpIngreso: vi.fn(),
    usarCodigoIngreso: vi.fn(),
    opcionesRegistroIngreso: vi.fn(),
    registrarPasskeyIngreso: vi.fn(),
    opcionesPasskeyIngreso: vi.fn(),
    verificarPasskeyIngreso: vi.fn(),
  };
});

vi.mock('../componentes/mfa/webauthn', function () {
  return {
    MENSAJE_PASSKEY_CANCELADA: 'cancelada',
    passkeysDisponibles: vi.fn().mockReturnValue(true),
    crearPasskey: vi.fn(),
    usarPasskey: vi.fn(),
  };
});

const TOKEN = '1.' + 'b'.repeat(43);
const ACCESO = {
  metodo: 'heredado' as const,
  tokenAcceso: 'token',
  usuario: { id: 9, nombre: 'Ana', clase: 'dueno' as const },
};

function renderizar(sesion: ValorSesion) {
  const enrutador = createMemoryRouter(
    [
      { path: '/verificacion-en-dos-pasos', Component: PaginaVerificacionMfa },
      {
        path: '/pedidos',
        Component: function () {
          return <p>Pedidos</p>;
        },
      },
      {
        path: '/iniciar-sesion',
        Component: function () {
          return <p>Inicio de sesión</p>;
        },
      },
    ],
    {
      initialEntries: [{ pathname: '/verificacion-en-dos-pasos', state: { origen: '/pedidos' } }],
    },
  );
  render(
    <ContextoSesion value={sesion}>
      <RouterProvider router={enrutador} />
    </ContextoSesion>,
  );
}

function conIngreso(requiere: 'enrolamiento' | 'verificacion', extra: Partial<ValorSesion> = {}) {
  return crearSesion({
    ingresoMfa: {
      metodo: 'heredado',
      ingreso: { token: TOKEN, venceEn: '2026-12-03T12:10:00.000Z', requiere },
    },
    ...extra,
  });
}

describe('PaginaVerificacionMfa', function () {
  beforeEach(function () {
    vi.mocked(estadoIngreso).mockReset();
  });

  it('sin ingreso pendiente vuelve al inicio de sesión', async function () {
    renderizar(crearSesion());
    expect(await screen.findByText('Inicio de sesión')).toBeInTheDocument();
  });

  it('en el enrolamiento prefiere la llave de acceso y ofrece la app como alternativa', async function () {
    vi.mocked(estadoIngreso).mockResolvedValue({
      requiere: 'enrolamiento',
      passkeys: 0,
      totp: false,
      codigosRecuperacion: 0,
    });
    renderizar(conIngreso('enrolamiento'));

    const passkey = await screen.findByRole('button', { name: 'Crear una llave de acceso' });
    const app = screen.getByRole('button', { name: 'Usar una app de autenticación' });
    expect(passkey.compareDocumentPosition(app) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(estadoIngreso).toHaveBeenCalledWith(TOKEN);
  });

  it('al confirmar la app muestra los códigos de recuperación antes de entrar', async function () {
    vi.mocked(estadoIngreso).mockResolvedValue({
      requiere: 'enrolamiento',
      passkeys: 0,
      totp: false,
      codigosRecuperacion: 0,
    });
    vi.mocked(nuevoTotpIngreso).mockResolvedValue({
      secreto: 'ABCDEFGHIJKLMNOP',
      uri: 'otpauth://totp/x',
    });
    vi.mocked(confirmarTotpIngreso).mockResolvedValue({
      acceso: ACCESO,
      codigosRecuperacion: ['AAAA-BBBB-CCCC-DDDD', 'EEEE-FFFF-GGGG-HHHH'],
    });
    const completarAcceso = vi.fn().mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(conIngreso('enrolamiento', { completarAcceso }));

    await usuario.click(
      await screen.findByRole('button', { name: 'Usar una app de autenticación' }),
    );
    expect(await screen.findByText('ABCD EFGH IJKL MNOP')).toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Código de la app'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(confirmarTotpIngreso).toHaveBeenCalledWith(TOKEN, '123456');
    expect(await screen.findByText('AAAA-BBBB-CCCC-DDDD')).toBeInTheDocument();
    expect(completarAcceso).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole('button', { name: 'Ya los guardé, continuar' }));
    expect(completarAcceso).toHaveBeenCalledWith(ACCESO);
    expect(await screen.findByText('Pedidos')).toBeInTheDocument();
  });

  it('en la verificación acepta el código de la app o uno de recuperación y avisa del bloqueo sin factores', async function () {
    vi.mocked(estadoIngreso).mockResolvedValue({
      requiere: 'verificacion',
      passkeys: 0,
      totp: true,
      codigosRecuperacion: 9,
    });
    vi.mocked(verificarTotpIngreso).mockRejectedValue(
      new ErrorApi(400, ['El código no es válido o ya se usó.']),
    );
    vi.mocked(usarCodigoIngreso).mockResolvedValue({ acceso: ACCESO, codigosRecuperacion: null });
    const completarAcceso = vi.fn().mockResolvedValue(undefined);
    const usuario = userEvent.setup();
    renderizar(conIngreso('verificacion', { completarAcceso }));

    expect(await screen.findByText(AVISO_SIN_FACTORES)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Usar mi llave de acceso' }),
    ).not.toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '000000');
    await usuario.click(screen.getByRole('button', { name: 'Verificar' }));
    expect(await screen.findByText('El código no es válido o ya se usó.')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await usuario.type(screen.getByLabelText('Código de recuperación'), 'AAAA-BBBB-CCCC-DDDD');
    await usuario.click(screen.getByRole('button', { name: 'Usar código de recuperación' }));

    expect(usarCodigoIngreso).toHaveBeenCalledWith(TOKEN, 'AAAA-BBBB-CCCC-DDDD');
    expect(completarAcceso).toHaveBeenCalledWith(ACCESO);
    expect(await screen.findByText('Pedidos')).toBeInTheDocument();
  });
});
