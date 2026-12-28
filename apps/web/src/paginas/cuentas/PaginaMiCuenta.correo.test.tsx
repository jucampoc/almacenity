import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { PerfilPropio } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { solicitarCambioCorreo } from '../../api/cuentas';
import { obtenerEstadoMfa } from '../../api/mfa';
import { obtenerPerfilPropio } from '../../api/seguridad';
import { crearPerfil, crearSesion, type UsuarioDePrueba } from '../../pruebas/sesion';
import { ContextoSesion } from '../../sesion/contexto';
import { PaginaMiCuenta } from './PaginaMiCuenta';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return { ...original, solicitarCambioCorreo: vi.fn() };
});

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, obtenerPerfilPropio: vi.fn() };
});

vi.mock('../../api/mfa', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mfa')>();
  return { ...original, obtenerEstadoMfa: vi.fn() };
});

const solicitar = vi.mocked(solicitarCambioCorreo);
const perfilPropio = vi.mocked(obtenerPerfilPropio);
const estadoMfa = vi.mocked(obtenerEstadoMfa);

const ENCARGADA: UsuarioDePrueba = { id: 3, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueña', rolPredeterminado: 'dueno' };
const MENSAJE = 'Te enviamos un enlace al correo nuevo.';

function perfilDe(usuario: UsuarioDePrueba): PerfilPropio {
  return {
    ...crearPerfil(usuario),
    telefono: null,
    correo: 'actual@correo.co',
    correoVerificado: true,
  };
}

function renderizar(usuario: UsuarioDePrueba) {
  perfilPropio.mockResolvedValue(perfilDe(usuario));
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={crearSesion({ usuario })}>
        <MemoryRouter>
          <PaginaMiCuenta />
        </MemoryRouter>
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

describe('PaginaMiCuenta: correo', function () {
  beforeEach(function () {
    solicitar.mockReset();
    perfilPropio.mockReset();
    estadoMfa.mockReset();
  });

  it('pide la contraseña, envía la solicitud y conserva el correo actual hasta confirmar', async function () {
    solicitar.mockResolvedValue({ mensaje: MENSAJE });
    const usuario = userEvent.setup();
    renderizar(ENCARGADA);

    expect(await screen.findByText('actual@correo.co')).toBeInTheDocument();
    expect(screen.getByText('Verificado')).toBeInTheDocument();
    expect(screen.queryByLabelText('Correo nuevo')).not.toBeInTheDocument();
    await usuario.click(await screen.findByRole('button', { name: 'Cambiar el correo de acceso' }));
    expect(screen.getByLabelText('Correo nuevo')).toHaveFocus();
    await usuario.type(screen.getByLabelText('Correo nuevo'), ' nuevo@correo.co ');
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Cambiar correo' }));

    expect(await screen.findByText(MENSAJE)).toBeInTheDocument();
    expect(solicitar).toHaveBeenCalledWith({
      correoNuevo: 'nuevo@correo.co',
      contrasena: 'clave-actual',
      reautenticacion: undefined,
    });
    expect(screen.queryByLabelText('Correo nuevo')).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Listo' }));
    expect(screen.getByText('actual@correo.co')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cambiar el correo de acceso' })).toHaveFocus();
    await usuario.click(await screen.findByRole('button', { name: 'Cambiar el correo de acceso' }));
    expect(screen.getByLabelText('Correo nuevo')).toHaveValue('');
    expect(screen.getByLabelText('Tu contraseña actual')).toHaveValue('');
    expect(estadoMfa).not.toHaveBeenCalled();
  });

  it('muestra los correos de recuperación al personal y no a los demás', async function () {
    renderizar(ENCARGADA);
    expect(
      await screen.findByRole('region', { name: 'Correos de recuperación' }),
    ).toBeInTheDocument();
    cleanup();
    renderizar({ id: 9, nombre: 'Técnico', rolPredeterminado: 'desarrollador' });
    expect(await screen.findByText('actual@correo.co')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Correos de recuperación' }),
    ).not.toBeInTheDocument();
  });

  it('una contraseña incorrecta muestra el error y conserva lo escrito', async function () {
    solicitar.mockRejectedValue(new ErrorApi(400, ['La contraseña no es correcta']));
    const usuario = userEvent.setup();
    renderizar(ENCARGADA);

    await usuario.click(await screen.findByRole('button', { name: 'Cambiar el correo de acceso' }));
    await usuario.type(screen.getByLabelText('Correo nuevo'), 'nuevo@correo.co');
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-mala');
    await usuario.click(screen.getByRole('button', { name: 'Cambiar correo' }));

    const tarjeta = screen.getByRole('group', { name: 'Correo de acceso' });
    expect(await within(tarjeta).findByRole('alert')).toHaveTextContent(
      'La contraseña no es correcta',
    );
    expect(screen.getByLabelText('Correo nuevo')).toHaveValue('nuevo@correo.co');
  });

  it('una cuenta con MFA confirma además un factor, fuera del formulario del correo', async function () {
    estadoMfa.mockResolvedValue({
      requerido: true,
      passkeys: [],
      totp: true,
      codigosRecuperacionDisponibles: 10,
      codigosRecuperacionDeshabilitados: false,
    });
    solicitar.mockResolvedValue({ mensaje: MENSAJE, codigoReemplazo: 'EEEE-FFFF-GGGG-HHHH' });
    const usuario = userEvent.setup();
    renderizar(DUENO);

    await usuario.click(await screen.findByRole('button', { name: 'Cambiar el correo de acceso' }));
    await usuario.type(screen.getByLabelText('Correo nuevo'), 'nuevo@correo.co');
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Cambiar correo' }));

    const campo = await screen.findByLabelText('Código de tu app de autenticación');
    expect(solicitar).not.toHaveBeenCalled();
    expect(campo.closest('form')?.id).not.toBe('formulario-correo');
    expect(screen.getByLabelText('Correo nuevo')).toBeDisabled();
    await usuario.type(campo, '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByText(MENSAJE)).toBeInTheDocument();
    expect(solicitar).toHaveBeenCalledWith({
      correoNuevo: 'nuevo@correo.co',
      contrasena: 'clave-actual',
      reautenticacion: { tipo: 'totp', codigo: '123456' },
    });
    expect(screen.getByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ya lo guardé' }));
    expect(screen.queryByText('EEEE-FFFF-GGGG-HHHH')).not.toBeInTheDocument();
  });
});
