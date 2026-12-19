import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  CorreoRecuperacion,
  EstadoCorreosRecuperacion,
  EstadoMfaCuenta,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import * as cuentas from '../../api/cuentas';
import { TarjetaCorreosRecuperacion } from './TarjetaCorreosRecuperacion';

vi.mock('../../api/cuentas', { spy: true });

const VACIO: EstadoCorreosRecuperacion = {
  correos: [],
  pendiente: null,
  factores: null,
  administradorUnico: null,
};
const TOTP: EstadoMfaCuenta = {
  requerido: true,
  passkeys: [],
  totp: true,
  codigosRecuperacionDisponibles: 10,
  codigosRecuperacionDeshabilitados: false,
};
const PENDIENTE = {
  correo: 'r***@correo.test',
  reemplazaId: null,
  venceEn: '2026-12-17T15:10:00.000Z',
};
const AGREGAR = 'Agregar un correo de recuperación';

function correo(id: number, datos: Partial<CorreoRecuperacion> = {}): CorreoRecuperacion {
  return {
    id,
    correo: `${id}***@correo.test`,
    situacion: 'disponible',
    verificadoEn: '2026-12-10T15:00:00.000Z',
    disponibleDesde: '2026-12-11T15:00:00.000Z',
    vigenteHasta: null,
    impedimento: null,
    ...datos,
  };
}

function renderizar(sesionCentral = true) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TarjetaCorreosRecuperacion sesionCentral={sesionCentral} className="" />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('TarjetaCorreosRecuperacion', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue(VACIO);
    vi.mocked(cuentas.solicitarCorreoRecuperacion).mockResolvedValue({ mensaje: 'Código enviado' });
    vi.mocked(cuentas.confirmarCorreoRecuperacion).mockResolvedValue({ mensaje: 'Verificado ya' });
  });

  it('sin sesión central explica cómo entrar y no consulta nada', function () {
    renderizar(false);
    expect(screen.getByText(/entra con el código de tu empresa/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(cuentas.obtenerCorreosRecuperacion).not.toHaveBeenCalled();
  });

  it('agrega un correo con la contraseña y lo verifica con el código recibido', async function () {
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('button', { name: AGREGAR }));
    await usuario.type(
      screen.getByLabelText('Correo de recuperación nuevo'),
      ' respaldo@correo.test ',
    );
    await usuario.type(screen.getByLabelText('Confirma tu contraseña'), 'clave-actual');
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue({
      ...VACIO,
      pendiente: PENDIENTE,
    });
    await usuario.click(screen.getByRole('button', { name: 'Enviar código' }));

    await usuario.type(await screen.findByLabelText('Código de verificación'), '123456');
    expect(vi.mocked(cuentas.solicitarCorreoRecuperacion).mock.calls[0][0]).toEqual({
      correo: 'respaldo@correo.test',
      contrasena: 'clave-actual',
    });
    expect(screen.getByText('Código enviado')).toBeInTheDocument();
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue({
      ...VACIO,
      correos: [correo(7, { situacion: 'en_espera' })],
    });
    await usuario.click(screen.getByRole('button', { name: 'Verificar correo' }));

    expect(await screen.findByText(/Podrá usarse desde el/)).toBeInTheDocument();
    expect(screen.getByText('Verificado ya')).toBeInTheDocument();
    expect(vi.mocked(cuentas.confirmarCorreoRecuperacion).mock.calls[0][0]).toBe('123456');
    expect(screen.queryByLabelText('Código de verificación')).not.toBeInTheDocument();
  });

  it('con MFA pide un factor antes de enviar y no ofrece los códigos de recuperación', async function () {
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue({
      ...VACIO,
      correos: [correo(4)],
      factores: TOTP,
    });
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('button', { name: 'Cambiar 4***@correo.test' }));
    expect(screen.getByText(/Seguirá sirviendo hasta que puedas usar el nuevo/)).toBeVisible();
    await usuario.type(screen.getByLabelText('Correo de recuperación nuevo'), 'otro@correo.test');
    await usuario.type(screen.getByLabelText('Confirma tu contraseña'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect(cuentas.solicitarCorreoRecuperacion).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Usar un código de recuperación' }),
    ).not.toBeInTheDocument();

    await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '654321');
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(function () {
      expect(vi.mocked(cuentas.solicitarCorreoRecuperacion).mock.calls[0][0]).toEqual({
        correo: 'otro@correo.test',
        contrasena: 'clave-actual',
        reemplazaId: 4,
        reautenticacion: { tipo: 'totp', codigo: '654321' },
      });
    });
  });

  it('con dos vigentes solo permite cambiarlos, y el saliente no se puede cambiar', async function () {
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue({
      ...VACIO,
      correos: [
        correo(1, { situacion: 'saliente', vigenteHasta: '2026-12-18T15:00:00.000Z' }),
        correo(2),
        correo(3, { situacion: 'en_espera' }),
      ],
    });
    renderizar();
    expect(await screen.findByText(/Se reemplazó. Sirve hasta el/)).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: AGREGAR })).not.toBeInTheDocument();
  });

  it('un error borra la contraseña, conserva el correo escrito y muestra el motivo', async function () {
    vi.mocked(cuentas.solicitarCorreoRecuperacion).mockRejectedValue(
      new ErrorApi(409, ['Ese correo ya es uno de tus correos de recuperación.']),
    );
    const usuario = renderizar();
    await usuario.click(await screen.findByRole('button', { name: AGREGAR }));
    await usuario.type(screen.getByLabelText('Correo de recuperación nuevo'), 'a@correo.test');
    await usuario.type(screen.getByLabelText('Confirma tu contraseña'), 'clave-actual');
    await usuario.click(screen.getByRole('button', { name: 'Enviar código' }));

    expect(await screen.findByText(/ya es uno de tus correos/)).toBeInTheDocument();
    expect(screen.getByLabelText('Correo de recuperación nuevo')).toHaveValue('a@correo.test');
    expect(screen.getByLabelText('Confirma tu contraseña')).toHaveValue('');
  });

  it('un código equivocado muestra el error', async function () {
    vi.mocked(cuentas.obtenerCorreosRecuperacion).mockResolvedValue({
      ...VACIO,
      pendiente: PENDIENTE,
    });
    vi.mocked(cuentas.confirmarCorreoRecuperacion).mockRejectedValue(
      new ErrorApi(400, ['El código no es válido o ya venció.']),
    );
    const usuario = renderizar();
    await usuario.type(await screen.findByLabelText('Código de verificación'), '000000');
    await usuario.click(screen.getByRole('button', { name: 'Verificar correo' }));
    expect(await screen.findByText('El código no es válido o ya venció.')).toBeInTheDocument();
  });
});
