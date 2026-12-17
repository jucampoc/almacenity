import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EstadoSeparacionPerfil } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import * as compra from '../../api/compra';
import { TarjetaSeparacion } from './TarjetaSeparacion';

vi.mock('../../api/compra', { spy: true });

const ESTADO: EstadoSeparacionPerfil = {
  conPerfil: true,
  estado: null,
  solicitadaEn: null,
  confirmadaEn: null,
  factores: null,
};

function renderizar() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TarjetaSeparacion className="" />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('TarjetaSeparacion', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    vi.mocked(compra.consultarSeparacion).mockResolvedValue(ESTADO);
    vi.mocked(compra.solicitarSeparacion).mockResolvedValue({ mensaje: '' });
    vi.mocked(compra.confirmarSeparacion).mockResolvedValue({ mensaje: '' });
    vi.mocked(compra.retirarSeparacion).mockResolvedValue({ mensaje: '' });
  });

  it('pide la contraseña y la confirmación expresa, y después el código del correo', async function () {
    const usuario = renderizar();
    const boton = await screen.findByRole('button', { name: 'Solicitar la separación' });
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    expect(boton).toBeDisabled();
    await usuario.click(screen.getByRole('checkbox'));
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({ ...ESTADO, estado: 'sin_confirmar' });
    await usuario.click(boton);

    await usuario.type(await screen.findByLabelText('Código de confirmación'), '123456');
    expect(vi.mocked(compra.solicitarSeparacion).mock.calls[0][0]).toEqual({
      contrasena: 'clave-actual',
    });
    expect(screen.getByLabelText('Tu contraseña actual')).toHaveValue('');
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({
      ...ESTADO,
      estado: 'en_revision',
      confirmadaEn: '2026-12-11T15:03:00.000Z',
    });
    await usuario.click(screen.getByRole('button', { name: 'Confirmar la solicitud' }));

    expect(await screen.findByText(/El soporte la está revisando/)).toBeInTheDocument();
    expect(vi.mocked(compra.confirmarSeparacion).mock.calls[0][0]).toBe('123456');
    expect(
      screen.queryByRole('button', { name: 'Solicitar la separación' }),
    ).not.toBeInTheDocument();
  });

  it('retira una solicitud en revisión con la contraseña', async function () {
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({ ...ESTADO, estado: 'en_revision' });
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('button', { name: 'Ya no quiero separarlo' }));
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    vi.mocked(compra.consultarSeparacion).mockResolvedValue(ESTADO);
    await usuario.click(screen.getByRole('button', { name: 'Retirar la solicitud' }));

    expect(await screen.findByRole('button', { name: 'Solicitar la separación' })).toBeDisabled();
    expect(vi.mocked(compra.retirarSeparacion).mock.calls[0][0]).toEqual({
      contrasena: 'clave-actual',
    });
  });

  it('si la cuenta tiene un factor, lo pide antes de enviar la solicitud', async function () {
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({
      ...ESTADO,
      factores: {
        requerido: false,
        passkeys: [],
        totp: true,
        codigosRecuperacionDisponibles: 10,
        codigosRecuperacionDeshabilitados: false,
      },
    });
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('checkbox'));
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Solicitar la separación' }));
    expect(compra.solicitarSeparacion).not.toHaveBeenCalled();

    await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '123456');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(function () {
      expect(vi.mocked(compra.solicitarSeparacion).mock.calls[0][0]).toEqual({
        contrasena: 'clave-actual',
        reautenticacion: { tipo: 'totp', codigo: '123456' },
      });
    });
  });

  it('con un código de recuperación muestra su reemplazo aunque la tarjeta cambie de estado', async function () {
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({
      ...ESTADO,
      factores: {
        requerido: false,
        passkeys: [],
        totp: true,
        codigosRecuperacionDisponibles: 10,
        codigosRecuperacionDeshabilitados: false,
      },
    });
    vi.mocked(compra.solicitarSeparacion).mockResolvedValue({
      mensaje: '',
      codigoReemplazo: 'EEEE-FFFF-GGGG-HHHH',
    });
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('checkbox'));
    await usuario.type(screen.getByLabelText('Tu contraseña actual'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Solicitar la separación' }));
    await usuario.click(screen.getByRole('button', { name: 'Usar un código de recuperación' }));
    await usuario.type(screen.getByLabelText('Código de recuperación'), 'AAAA-BBBB-CCCC-DDDD');
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({ ...ESTADO, estado: 'sin_confirmar' });
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByLabelText('Código de confirmación')).toBeInTheDocument();
    expect(screen.getByText('EEEE-FFFF-GGGG-HHHH')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ya lo guardé' }));
    expect(screen.queryByText('EEEE-FFFF-GGGG-HHHH')).not.toBeInTheDocument();
  });

  it('con la contraseña equivocada muestra el error y la borra del campo', async function () {
    vi.mocked(compra.solicitarSeparacion).mockRejectedValue(
      new ErrorApi(400, ['La contraseña no es correcta']),
    );
    const usuario = renderizar();
    await usuario.type(await screen.findByLabelText('Tu contraseña actual'), 'otra');
    await usuario.click(screen.getByRole('checkbox'));
    await usuario.click(screen.getByRole('button', { name: 'Solicitar la separación' }));

    expect(await screen.findByText('La contraseña no es correcta')).toBeInTheDocument();
    await waitFor(function () {
      expect(screen.getByLabelText('Tu contraseña actual')).toHaveValue('');
    });
    expect(screen.queryByLabelText('Código de confirmación')).not.toBeInTheDocument();
  });

  it('sin perfil no ofrece nada', async function () {
    vi.mocked(compra.consultarSeparacion).mockResolvedValue({ ...ESTADO, conPerfil: false });
    renderizar();
    expect(await screen.findByText(/no tiene un perfil de cliente/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
