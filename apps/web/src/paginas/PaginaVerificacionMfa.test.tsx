import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CODIGO_ACEPTACIONES_PENDIENTES, type TextoLegal } from '@almacenity/tipos';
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
      aceptaciones: [],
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
      aceptaciones: [],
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

    expect(confirmarTotpIngreso).toHaveBeenCalledWith(TOKEN, '123456', undefined);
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
      aceptaciones: [],
    });
    vi.mocked(verificarTotpIngreso).mockRejectedValue(
      new ErrorApi(400, ['El código no es válido o ya se usó.']),
    );
    vi.mocked(usarCodigoIngreso).mockResolvedValue({
      acceso: ACCESO,
      codigosRecuperacion: ['EEEE-FFFF-GGGG-HHHH'],
    });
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

    expect(usarCodigoIngreso).toHaveBeenCalledWith(TOKEN, 'AAAA-BBBB-CCCC-DDDD', undefined);
    expect(await screen.findByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Guarda tu código nuevo' })).toBeInTheDocument();
    expect(completarAcceso).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole('button', { name: 'Ya lo guardé, continuar' }));
    expect(completarAcceso).toHaveBeenCalledWith(ACCESO);
    expect(await screen.findByText('Pedidos')).toBeInTheDocument();
  });

  describe('con aceptaciones pendientes', function () {
    const TERMINOS: TextoLegal = {
      finalidad: 'terminos',
      version: 'prueba-1',
      url: 'https://ejemplo.test/terminos',
    };
    const AVISO: TextoLegal = {
      finalidad: 'aviso_tratamiento',
      version: 'prueba-a',
      url: 'https://ejemplo.test/aviso',
    };
    const ESTADO = {
      requiere: 'verificacion' as const,
      passkeys: 0,
      totp: true,
      codigosRecuperacion: 9,
    };

    beforeEach(function () {
      vi.mocked(verificarTotpIngreso).mockReset();
    });

    it('pide aceptarlas antes de mostrar los factores y las envía con el código', async function () {
      vi.mocked(estadoIngreso).mockResolvedValue({ ...ESTADO, aceptaciones: [TERMINOS, AVISO] });
      vi.mocked(verificarTotpIngreso).mockResolvedValue({
        acceso: ACCESO,
        codigosRecuperacion: null,
      });
      const usuario = userEvent.setup();
      renderizar(conIngreso('verificacion'));

      const continuar = await screen.findByRole('button', { name: 'Aceptar y continuar' });
      expect(continuar).toBeDisabled();
      expect(screen.queryByLabelText('Código de tu app de autenticación')).not.toBeInTheDocument();
      await usuario.click(screen.getByLabelText('Acepto los términos y condiciones'));
      expect(continuar).toBeDisabled();
      await usuario.click(
        screen.getByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      await usuario.click(continuar);
      expect(verificarTotpIngreso).not.toHaveBeenCalled();

      await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '123456');
      await usuario.click(screen.getByRole('button', { name: 'Verificar' }));
      expect(verificarTotpIngreso).toHaveBeenCalledWith(TOKEN, '123456', {
        terminos: 'prueba-1',
        avisoTratamiento: 'prueba-a',
      });
      expect(await screen.findByText('Pedidos')).toBeInTheDocument();
    });

    it('si un texto cambia antes de confirmar, vuelve a pedir solo el pendiente y no entra', async function () {
      vi.mocked(estadoIngreso).mockResolvedValue({ ...ESTADO, aceptaciones: [TERMINOS] });
      vi.mocked(verificarTotpIngreso).mockRejectedValue(
        new ErrorApi(409, ['Los textos cambiaron.'], {
          codigo: CODIGO_ACEPTACIONES_PENDIENTES,
          textos: [{ ...TERMINOS, version: 'prueba-2' }],
        }),
      );
      const completarAcceso = vi.fn();
      const usuario = userEvent.setup();
      renderizar(conIngreso('verificacion', { completarAcceso }));

      await usuario.click(await screen.findByLabelText('Acepto los términos y condiciones'));
      await usuario.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));
      await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '123456');
      await usuario.click(screen.getByRole('button', { name: 'Verificar' }));

      expect(await screen.findByText('Los textos cambiaron.')).toBeInTheDocument();
      expect(screen.getByLabelText('Acepto los términos y condiciones')).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Aceptar y continuar' })).toBeDisabled();
      expect(completarAcceso).not.toHaveBeenCalled();
    });
  });
});
